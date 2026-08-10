# RHAS — Database Decisions (v1)

This document records pragmatic decisions for implementing RHAS v1 on PostgreSQL with Prisma in mind. It focuses on ID strategies, timestamps, soft-delete semantics, unique constraints, foreign key philosophy, historical data preservation, auditability, timezone handling, and multi-company readiness.

1. ID strategy

- Use UUIDs (v4) as primary keys for all domain entities (company, branch, department, position, employee, user, role, permission, shift, work_schedule, attendance, leave_request, approval_request, audit_log, etc.).
- Rationale: UUIDs simplify cross-environment merging, offline clients, and reduce the need for a centralized ID generator. Prisma has first-class UUID support with PostgreSQL (uuid type).
- Implementation notes: Use PostgreSQL uuid type, default gen_random_uuid() (pgcrypto) or uuid_generate_v4() depending on environment. Application should set IDs where appropriate to avoid DB-specific dependency in some environments.

2. Timestamps

- Use timestamptz (timestamp with time zone) for all event timestamps (created_at, updated_at, clock_in_at, clock_out_at, approved_at). Store UTC values. Application must always write UTC values.
- Standard fields on most tables: created_at (timestamptz, default now()), updated_at (timestamptz, updated on changes). Use DB triggers or application-layer updated_at updates; initially prefer application-managed updates for simplicity.

3. Soft-delete / inactive strategy

- Use soft-delete semantics for master/reference data and for entities where historical references must remain valid.
  - Preferred pattern: active BOOLEAN (default TRUE) and optional deleted_at timestamptz (nullable).
  - Avoid hard DELETE for Company-scoped masters (Branch, Department, Position, WorkLocation, Shift, Role, Permission, LeaveType).
- For transactional data (Attendance, LeaveRequest), never hard-delete; either never delete or move to an archival table/process. At minimum, use active/status fields and keep records for audit.

4. Unique constraints and partial unique indexes

- Enforce business uniqueness at the DB level where possible:
  - Company-scoped unique keys: (company_id, code) for masters such as branch, department, position, shift, work_location, leave_type.
  - User.employee_id uniqueness only for active users: create partial unique index on user(employee_id) WHERE active = true (enforces at most one active user per employee in v1).
  - User.username or user.email uniqueness should be globally unique (or company-scoped depending on product requirements). In v1, prefer global uniqueness on email.

5. Foreign key philosophy

- Use explicit foreign keys to maintain referential integrity for current and future operations.
- On DELETE: prefer RESTRICT / NO ACTION to prevent accidental cascade deletes of historical data. Avoid ON DELETE CASCADE for masters referenced by transactions.
- When a parent master must be removed, require an explicit migration: either mark inactive or move referencing historical fields to cached denormalized copies (e.g., store master_code and master_name on transactional records at creation time) to ensure historical queries remain stable.

6. Historical data preservation

- Immutable or append-only approach for critical transactional data:
  - Attendance: do not overwrite originals. Corrections should create AttendanceCorrection records that reference original attendance_id. Optionally, create a versioning pattern where attendance records have a version number and corrections create a new version linked to the previous version.
  - When referencing master data from transactions, store both foreign key and denormalized snapshot fields (e.g., store department_id and department_name_at_time) if the business requires exact historical display even after master edits.

7. Auditability

- AuditLog table is mandatory and append-only. Should contain: id (UUID), entity_type (text), entity_id (UUID), action (enum/text), actor_user_id (UUID, nullable), timestamp (timestamptz), delta JSONB, correlation_id (nullable UUID or text) and metadata.
- All application-level state changes that affect business invariants must write an AuditLog entry in the same transaction when possible.

8. Timezone and date handling

- Store all timestamps as UTC using timestamptz. Convert user-local times at the application layer for display.
- For date-only fields (e.g., schedule_date, leave start/end dates), use date type. Documents and policy decisions that rely on local date boundaries (e.g., shifting across midnight) must be handled in application logic aware of employee timezone and company policy.

9. Multi-company readiness

- Design all masters and transactional tables with company_id when applicable to allow multi-company support in future:
  - company_id on masters (branch, department, position, shift, work_location, leave_type, role)
  - company_id on employees and users where relevant
- Decisions for strict tenant isolation (separate DB/schema per tenant) are out of scope for v1; for now, design-level multi-company readiness is sufficient.

10. Indexing & performance

- Indexes to add initially:
  - Attendance(employee_id, clock_in_at) and Attendance(employee_id, clock_out_at)
  - WorkSchedule(employee_id, schedule_date)
  - ShiftAssignment(employee_id, shift_id)
  - LeaveRequest(employee_id, start_date, end_date)
  - AuditLog(entity_type, entity_id, timestamp)
- Later optimizations: partition Attendance by month/year or use materialized views for heavy reporting.

11. Data types and JSON usage

- Use JSONB for flexible metadata fields (e.g., clock_in_evidence JSONB, AuditLog.delta JSONB), but avoid over-reliance on JSONB for data that will be queried frequently—prefer explicit columns for common filters.

12. Referential snapshots vs normalization

- For many transactional records (Attendance, LeaveRequest), in addition to foreign keys, store snapshot fields of key master attributes that are important to historical reporting (e.g., department_name, position_title) if business requires exact historical rendering.

13. Migration and backward compatibility

- Schema changes must preserve existing data and not retroactively modify historical transactional fields that should remain stable. Use data migrations that populate snapshot fields when introducing them.

Summary
These database decisions balance pragmatic implementation on PostgreSQL + Prisma with the business needs for historical fidelity and auditability. They avoid dangerous cascade deletes, prefer soft-delete semantics for masters, and recommend UUIDs and timestamptz for robust cross-environment behavior.
