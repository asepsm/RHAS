# RHAS — ER Diagram (v1)

Below is a Mermaid ER diagram representing the core v1 entities and relationships for RHAS. The diagram models only the approved v1 domain entities and relationships and reflects the architecture corrections provided.

```mermaid
erDiagram
    %% Core organization
    COMPANY ||--o{ BRANCH : has
    COMPANY ||--o{ DEPARTMENT : has
    COMPANY ||--o{ POSITION : has
    COMPANY ||--o{ WORKLOCATION : has
    COMPANY ||--o{ SHIFT : owns
    COMPANY ||--o{ LEAVETYPE : has

    %% Optional association: Department may belong to a Branch
    BRANCH ||--o{ DEPARTMENT : "optional association"

    %% Employee and assignments
    COMPANY ||--o{ EMPLOYEE : employs
    BRANCH ||--o{ EMPLOYEE : "optional assignment"
    DEPARTMENT ||--o{ EMPLOYEE : "optional assignment"
    POSITION ||--o{ EMPLOYEE : "optional assignment"

    %% Identity & Access (explicit join entities)
    EMPLOYEE ||--o{ USER : "may have (nullable)"
    USER ||--o{ USERROLE : "assigns"
    ROLE ||--o{ USERROLE : "assigned to"
    ROLE ||--o{ ROLEPERMISSION : "grants"
    PERMISSION ||--o{ ROLEPERMISSION : "granted by"

    %% Attendance domain - Attendance & AttendanceEvent
    EMPLOYEE ||--o{ ATTENDANCE : "records (1 per work_date)"
    ATTENDANCE ||--o{ ATTENDANCEEVENT : "has events"
    ATTENDANCE ||--o{ ATTENDANCECORRECTION : "may have corrections"

    %% WorkSchedule is date-specific expected schedule (company derivable via Employee)
    EMPLOYEE ||--o{ WORKSCHEDULE : assigned
    SHIFT ||--o{ WORKSCHEDULE : defines

    %% ShiftAssignment supports date ranges
    EMPLOYEE ||--o{ SHIFTASSIGNMENT : assigned
    SHIFT ||--o{ SHIFTASSIGNMENT : assigned

    %% Leave & approval (explicit approval model)
    EMPLOYEE ||--o{ LEAVEREQUEST : requests
    LEAVETYPE ||--o{ LEAVEREQUEST : categorizes
    LEAVEREQUEST ||--o{ APPROVALREQUEST : may_create
    ATTENDANCECORRECTION ||--o{ APPROVALREQUEST : may_create
    APPROVALREQUEST ||--o{ APPROVALSTEP : contains

    %% Platform / audit
    AUDITLOG : "append-only audit trail (entity_type, entity_id references)"

    %% Devices (future)
    DEVICE ||--o{ ATTENDANCEEVENT : may_record
    WORKLOCATION ||--o{ ATTENDANCEEVENT : may_record

    %% Primary keys and sample fields (descriptive only)
    COMPANY : UUID id PK
    COMPANY : text name

    BRANCH : UUID id PK
    BRANCH : UUID company_id FK
    BRANCH : text code

    DEPARTMENT : UUID id PK
    DEPARTMENT : UUID company_id FK
    DEPARTMENT : UUID branch_id FK?  %% nullable

    POSITION : UUID id PK
    POSITION : UUID company_id FK

    EMPLOYEE : UUID id PK
    EMPLOYEE : UUID company_id FK
    EMPLOYEE : UUID branch_id FK?  %% nullable assignment
    EMPLOYEE : UUID department_id FK? %% nullable assignment
    EMPLOYEE : UUID position_id FK? %% nullable assignment

    USER : UUID id PK
    USER : UUID employee_id FK?  %% optional link (nullable)
    USER : boolean active

    USERROLE : UUID user_id FK
    USERROLE : UUID role_id FK
    USERROLE : "composite PK (user_id, role_id)"

    ROLE : UUID id PK
    ROLE : UUID company_id FK  %% company-scoped role
    ROLE : text name

    ROLEPERMISSION : UUID role_id FK
    ROLEPERMISSION : UUID permission_id FK
    ROLEPERMISSION : "composite PK (role_id, permission_id)"

    PERMISSION : UUID id PK
    PERMISSION : text name  %% globally scoped

    SHIFT : UUID id PK
    SHIFT : UUID company_id FK

    SHIFTASSIGNMENT : UUID id PK
    SHIFTASSIGNMENT : UUID employee_id FK
    SHIFTASSIGNMENT : UUID shift_id FK
    SHIFTASSIGNMENT : date start_date
    SHIFTASSIGNMENT : date end_date

    WORKSCHEDULE : UUID id PK
    WORKSCHEDULE : UUID employee_id FK
    WORKSCHEDULE : UUID shift_id FK
    WORKSCHEDULE : date schedule_date
    WORKSCHEDULE : text status

    ATTENDANCE : UUID id PK
    ATTENDANCE : UUID employee_id FK
    ATTENDANCE : date work_date
    ATTENDANCE : text status
    ATTENDANCE : UUID work_schedule_id FK?  %% optional
    ATTENDANCE : "UNIQUE(employee_id, work_date)"

    ATTENDANCEEVENT : UUID id PK
    ATTENDANCEEVENT : UUID attendance_id FK
    ATTENDANCEEVENT : text event_type  %% e.g., clock_in / clock_out
    ATTENDANCEEVENT : timestamptz occurred_at
    ATTENDANCEEVENT : numeric latitude
    ATTENDANCEEVENT : numeric longitude
    ATTENDANCEEVENT : numeric accuracy
    ATTENDANCEEVENT : UUID work_location_id FK?  %% optional
    ATTENDANCEEVENT : UUID device_id FK?  %% optional
    ATTENDANCEEVENT : text evidence_reference
    ATTENDANCEEVENT : boolean face_verified
    ATTENDANCEEVENT : numeric face_match_score
    ATTENDANCEEVENT : jsonb metadata

    ATTENDANCECORRECTION : UUID id PK
    ATTENDANCECORRECTION : UUID attendance_id FK
    ATTENDANCECORRECTION : jsonb corrected_values
    ATTENDANCECORRECTION : UUID requested_by_user_id FK
    ATTENDANCECORRECTION : UUID approved_by_user_id FK?
    ATTENDANCECORRECTION : text status

    LEAVETYPE : UUID id PK
    LEAVETYPE : UUID company_id FK

    LEAVEREQUEST : UUID id PK
    LEAVEREQUEST : UUID employee_id FK
    LEAVEREQUEST : UUID leave_type_id FK

    APPROVALREQUEST : UUID id PK
    APPROVALREQUEST : UUID leave_request_id FK?  %% exactly one of leave_request_id or attendance_correction_id must be populated
    APPROVALREQUEST : UUID attendance_correction_id FK?

    APPROVALSTEP : UUID id PK
    APPROVALSTEP : UUID approval_request_id FK
    APPROVALSTEP : integer step_order
    APPROVALSTEP : UUID reviewer_user_id FK?
    APPROVALSTEP : text status
    APPROVALSTEP : timestamptz decided_at

    AUDITLOG : UUID id PK
    AUDITLOG : UUID actor_user_id FK?
    AUDITLOG : text entity_type
    AUDITLOG : UUID entity_id
    AUDITLOG : text action
    AUDITLOG : timestamptz occurred_at
    AUDITLOG : jsonb delta
    AUDITLOG : UUID correlation_id
    AUDITLOG : UUID request_id
    AUDITLOG : text ip_address
    AUDITLOG : text user_agent

    DEVICE : UUID id PK
    DEVICE : UUID worklocation_id FK?

```

Notes

- Attendance and AttendanceEvent
  - Attendance is the daily attendance aggregate: one Attendance row per employee per work_date (UNIQUE(employee_id, work_date)).
  - AttendanceEvent is an explicit, timestamped event belonging to an Attendance aggregate. WorkLocation and Device references belong to AttendanceEvent, not to Attendance itself. AttendanceEvent preserves clock-in/out evidence and geo/device metadata and is append-only.

- AttendanceCorrection
  - AttendanceCorrection references Attendance and records corrected values, reason, requester, approver and status. Corrections do not duplicate Attendance aggregates or silently overwrite originals — they are separate transactional records subject to approval.

- WorkSchedule & ShiftAssignment
  - WorkSchedule is date-specific: (employee_id, shift_id, schedule_date, status). company_id is not required on WorkSchedule because it can be derived from Employee.company_id.
  - ShiftAssignment supports a date range (start_date, end_date) to represent recurring or multi-day assignments.

- Identity & Access
  - User.employee_id is nullable. At most one active User may reference an Employee (enforce with a partial unique index: UNIQUE(employee_id) WHERE active = true).
  - Role is company-scoped (role.company_id). Permission remains globally scoped. UserRole and RolePermission are explicit join entities with composite primary keys.

- Approval model
  - ApprovalRequest explicitly references either a leave_request_id or attendance_correction_id (exactly one must be populated) instead of using a polymorphic subject model.
  - ApprovalStep belongs to ApprovalRequest and supports multi-step approval workflows.

- AuditLog
  - AuditLog is append-only and includes actor_user_id, entity_type, entity_id, action, occurred_at, delta (JSONB), correlation_id, request_id, ip_address, and user_agent for complete traceability.

- Devices and WorkLocation
  - Device remains a platform/future entity. AttendanceEvent may reference Device and WorkLocation as optional metadata fields.

- Join tables
  - USERROLE (user_id, role_id) and ROLEPERMISSION (role_id, permission_id) are explicit join tables with composite primary keys and foreign keys enforcing referential integrity.

This diagram and notes reflect the approved architecture corrections and are intentionally aligned with a practical PostgreSQL + Prisma implementation while preserving historical integrity and auditability.
