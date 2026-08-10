# RHAS — Business Rules and Invariants (v1)

This document lists the key business rules and invariants that must be enforced by the application and/or database for RHAS v1. Rules are grouped by domain area and include guidance on where enforcement is expected (DB constraints, application logic, or both).

Global principles

- All timestamps used for business events are stored in UTC (see database-decisions.md for details).
- Master/reference data uses soft-delete or an "active" flag so historical transactions remain valid even after items are deactivated.
- Audit logs are append-only and must capture actor, timestamp, action, and sufficient payload to reconstruct the change.

Organization

- Company is the top-level owner of data for a given tenant (v1 assumes a single-company workspace but designs should be multi-company ready).
- Branch must reference a Company. Branch.company_id is required.
- Department must reference a Company; optionally reference a Branch.
- Position must reference a Company.
- Unique constraints: within a Company, certain masters (Branch.code, Department.code, Position.code, WorkLocation.code, Shift.code, LeaveType.code) should be unique.

Employee & Employment

- Employee.company_id is required; an employee belongs to exactly one Company at a time in v1.
- Employee may optionally reference branch_id, department_id, and position_id to indicate assignment. Those references must point to active masters or preserve validity when masters are deactivated (historical lookups use soft-delete semantics).
- Invariant: An Employee may exist with no linked User account.
- Invariant: At most one active User account may reference an Employee (enforced by a uniqueness constraint on User.employee_id where user.active = true). Application should enforce during account creation.

Identity & Access

- User contains authentication and profile details. User.employee_id is optional and may be null.
- Users may have multiple Roles (M:N). RolePermission implements mappings from Roles to Permissions.
- Role and Permission masters are company-scoped; Roles may be shared across branches.
- Permission names should be globally unique within the system (or at least within a Company).
- Invariant: Deleting a Role that has assignments must be handled by deactivating the Role (soft-delete) or requiring a safe migration of assignments.

Attendance

- WorkLocation belongs to Company and may optionally belong to Branch.
- Shift describes expected working hours (start_time, end_time, timezone-agnostic or stored in UTC offset terms) and possibly grace windows and break rules.
- WorkSchedule assigns an expected shift to an employee for a date or date range.
- Attendance records actual clock-in and clock-out events; each Attendance entry must preserve:
  - clock_in_at (timestamp with timezone)
  - clock_in_evidence (reference to evidence: device id, image/file id, geo coordinates, or structured metadata)
  - clock_out_at (nullable until clock-out)
  - clock_out_evidence
  - created_by and created_at
  - optionally, linked work_schedule_id
- Invariant: Attendance records must not be silently rewritten. Any correction must produce an AttendanceCorrection record that references the original Attendance id and stores corrected values and reason.
- AttendanceCorrection must contain: corrected_values (structured JSON), requested_by (user id), approved_by (user id, nullable until approved), created_at, status (pending/approved/rejected), and reference to original attendance_id.
- Invariant: Historical attendance queries must be possible even if Employee or masters (Shift/WorkLocation) are marked inactive.

Leave & Approval

- LeaveType is master data describing policies (sick, paid, unpaid, etc.). LeaveType belongs to Company.
- LeaveRequest contains: employee_id, leave_type_id, start_date, end_date, number_of_days, status (draft/pending/approved/rejected/cancelled), related approval_request_id, created_by, created_at.
- ApprovalRequest is a generic approval entity referencing a subject (e.g., LeaveRequest or AttendanceCorrection). ApprovalRequest contains reviewer role/chain, status, decisions and timestamps.
- Invariant: LeaveRequest approval status must be driven by ApprovalRequest; no direct bypass of approval workflow.

Audit & History

- AuditLog entries are append-only and immutable. Each record must contain: entity_type, entity_id, actor_user_id (nullable for system actions), action_type, timestamp, delta (JSON), and optionally correlation_id for multi-step operations.
- Any change to transactional or master data that affects business-critical invariants must generate an AuditLog entry.

Data integrity rules (where to enforce)

- Database-level constraints (recommended): NOT NULL for required foreign keys (where appropriate), UNIQUE constraints for business keys (e.g., Company-scoped codes), CHECK constraints for simple value restrictions (status enums if not modeled at application layer), and foreign keys with RESTRICT/NO ACTION on delete to avoid accidental data loss.
- Application-level enforcement: complex invariants (e.g., ensuring at most one active User per Employee, multi-step approval flows, and attendance correction approval) should be enforced by the application with database safeguards (unique partial indexes, transaction-wrapped updates) where possible.

Performance & practicality

- Attendance queries will be high-volume and must be indexed on employee_id and timestamp ranges. Use partitioning or date-based indices later if needed.
- WorkSchedule and ShiftAssignment must be designed to serve daily lookups efficiently (index on employee_id + date).

Error handling and operations

- Do not hard-delete masters referenced by historical transactions; instead mark inactive and optionally record end_date.
- Corrections and approval flows should be auditable and reversible where policy permits (record both request and resolved states).

This set of rules provides a baseline of invariants to guide the implementation and the database schema design. When implementing the database schema or application logic, map each rule to either a database constraint, an application enforcement point, or both, and ensure AuditLog captures the change for compliance and traceability.
