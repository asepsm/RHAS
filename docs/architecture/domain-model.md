# RHAS — Domain Model (v1)

This document describes the first-cut domain model for RHAS (Rasyha Human Resource Attendance System) v1. It defines entities, aggregates, and the separation between reference/master data, transaction data, and audit data. The design is pragmatic for PostgreSQL + Prisma and is intentionally conservative to keep the implementation straightforward.

Scope (v1)

- Organization: Company, Branch, Department, Position, Employee
- Identity & Access: User, Role, Permission, UserRole, RolePermission
- Attendance: WorkLocation, Shift, ShiftAssignment, WorkSchedule, Attendance, AttendanceCorrection
- Leave & Approval: LeaveType, LeaveRequest, ApprovalRequest
- Platform: AuditLog, Device (future)

Conceptual classification

Entities vs Aggregates

- Entity: a domain object with identity (e.g., Employee, User, Attendance).
- Aggregate Root: an entity that acts as the transactional boundary (consistency boundary) for related objects. Aggregates are the primary unit of consistency for business operations.

Proposed aggregate roots (v1)

- Company (aggregate root): owns Branches, Departments, Positions, WorkLocations, Shifts, LeaveTypes.
- Employee (aggregate root): holds employment assignments (branch/department/position references) and is the principal subject of Attendance and Leave operations.
- User (aggregate root): identity/authentication and authorization (roles). A User may reference an Employee.
- Role (aggregate root): contains Permissions; RolePermission join is part of Role's consistency.
- Attendance (aggregate root): records of daily attendance (clock-in/out), with corrections attached but not overwriting original records.
- LeaveRequest (aggregate root): leave application and lifecycle; ApprovalRequest references the LeaveRequest.

Reference / Master Data

- Company, Branch, Department, Position, WorkLocation, Shift, LeaveType, Role, Permission
- Characteristics: mostly stable; used by many transactional entities. Implemented as master/reference tables with soft-delete/inactive semantics so historical transactions remain valid.

Transaction Data

- Attendance, AttendanceCorrection, WorkSchedule, ShiftAssignment, LeaveRequest, ApprovalRequest
- Characteristics: time-bound, frequently written, must be immutable or append-only for historical fidelity (corrections should be explicit and auditable).

Audit Data

- AuditLog: immutable records describing who changed what and when. Stores actor, timestamp, action, and delta payloads sufficient for traceability.

Key domain relationships (summary)

- Company -> Branch (1:N)
- Company -> Department (1:N)
- Department -> Branch (0..1) (a department may optionally be associated with a branch)
- Company -> Position (1:N)
- Company -> WorkLocation (1:N)
- Branch -> WorkLocation (0..N)
- Employee -> Company (N:1) (employee belongs to one company at a time in v1)
- Employee -> Branch / Department / Position (0..1 each; assignment fields on Employee)
- Employee -> User (0..1) (an Employee may have a User account; at most one active User per employee in v1)
- User -> Role (M:N via UserRole)
- Role -> Permission (M:N via RolePermission)
- Shift -> WorkSchedule/ShiftAssignment (defines expected hours)
- WorkSchedule -> Employee (assign expected shift to employee/date)
- Attendance -> Employee (records clock-in/out evidence; preserves original record and links to corrections)
- AttendanceCorrection -> Attendance (references the original attendance row)
- LeaveRequest -> Employee, LeaveType (transactional; linked to ApprovalRequest)

Notes on separation

- Employee and User are separate concepts: Employee stores employment data; User stores authentication/authorization information. An Employee can exist without a User account.
- Authentication is deliberately separated from employment data to allow HR operations independently of access control.

Immutability and history

- Attendance & corrections: original Attendance records must remain queryable. Corrections create a new record referencing the original (or a versioned audit trail), never silently overwrite original fields.
- Master/reference data should use soft-delete and/or an active flag to preserve historical referential integrity for existing transactions.

Appendix: short glossary

- Aggregate Root: Entity that serves as the transactional and consistency boundary.
- Reference/Master Data: relatively static domain lists used as lookup values.
- Transaction Data: operational data capturing events or state changes (attendance, leave requests).
- Audit Data: append-only logs for traceability and compliance.

This model is intentionally minimal and optimized for a straightforward PostgreSQL + Prisma implementation while preserving business requirements around historical data and auditability.
