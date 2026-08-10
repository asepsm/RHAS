# RHAS — Database Blueprint (PostgreSQL + Prisma)

Purpose
This document is the authoritative implementation specification for the RHAS v1 database schema targeting PostgreSQL and designed to be implemented with Prisma. It maps the approved domain model, ERD, and database decisions into a concrete table-by-table blueprint including columns, types, constraints, indexes, enums, foreign keys and operational notes.

Global rules and conventions

- Primary keys: UUIDs using PostgreSQL `uuid` type.
  - DB default: `gen_random_uuid()` (pgcrypto extension). Application may also supply UUIDs.
- Timestamps: `timestamptz` for all event timestamps. Application must write UTC values.
- Date-only values: `date` for schedule/work dates, leave dates, assignment start/end.
- Company timezone: `company.timezone` is required (IANA timezone name). `work_location.timezone` may optionally override.
- Master data: use `is_active boolean DEFAULT true` and optional `deleted_at timestamptz` where appropriate.
- Transactional data must not be hard-deleted. Prefer `status` fields or `is_active` flags; keep deleted data for audit.
- All foreign keys default to `ON DELETE NO ACTION` / `RESTRICT` (to avoid cascading deletes on HR transactions).
- Use `jsonb` only for flexible metadata, evidence references, and audit deltas. Do NOT store binaries/images — store references (URLs, object keys).
- Partial unique index for User→Employee: `UNIQUE(user.employee_id) WHERE user.is_active = true` to enforce at most one active User per Employee.
- Attendance uniqueness: `UNIQUE(employee_id, work_date)` on `attendance`.

Enums (PostgreSQL enum suggestions and explanation)

- employee_status (purpose: represent employment lifecycle)
  - Values: 'pending', 'active', 'on_leave', 'suspended', 'terminated', 'retired'
  - Explanation: governs payroll/benefits/permissions availability and whether an employee may be assigned schedules.

- attendance_status (purpose: daily attendance aggregate state)
  - Values: 'draft', 'present', 'absent', 'partial', 'corrected'
  - Explanation: high-level daily status derived from events and corrections.

- attendance_event_type (purpose: categorize low-level attendance events)
  - Values: 'clock_in', 'clock_out', 'break_start', 'break_end', 'manual_entry', 'system_sync'
  - Explanation: used to compute daily attendance and to filter event types in queries.

- attendance_correction_status
  - Values: 'pending', 'approved', 'rejected', 'cancelled'
  - Explanation: lifecycle of a correction request.

- work_schedule_status
  - Values: 'scheduled', 'confirmed', 'cancelled', 'exception'
  - Explanation: allows schedule lifecycle tracking per employee/date.

- leave_request_status
  - Values: 'draft', 'pending', 'approved', 'rejected', 'cancelled'
  - Explanation: lifecycle of a leave application.

- approval_status
  - Values: 'pending', 'in_progress', 'approved', 'rejected', 'cancelled'
  - Explanation: overall request approval status.

- approval_step_status
  - Values: 'pending', 'approved', 'rejected', 'skipped'
  - Explanation: per-step decision state within a multi-step ApprovalRequest.

Table-by-table blueprint
Each table section lists: Purpose, Primary key, Columns (name, type, nullable/not null, default), Foreign keys (+ ON DELETE), Unique constraints, Indexes, Status/enum notes and Audit considerations.

1. company

- Purpose: Top-level organizational tenant owner and source of canonical timezone/policy.
- Primary key: id UUID PK
- Columns:
  - id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL
  - name text NOT NULL
  - code text NOT NULL -- short company code
  - timezone text NOT NULL -- IANA tz name, required
  - metadata jsonb NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys: none
- ON DELETE: N/A
- Unique constraints:
  - UNIQUE(code) -- global company code unique
- Indexes:
  - idx_company_name ON company(name) -- supports name lookups
- Status/enum: uses is_active
- Audit: changes to company should generate AuditLog entries (company edits/archival)

2. branch

- Purpose: Geographical or operational subdivisions of a Company.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - code text NOT NULL
  - name text NOT NULL
  - address text NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code) -- company-scoped branch code
- Indexes:
  - idx_branch_company_id ON branch(company_id)
  - idx_branch_code ON branch(company_id, code)
  - idx_branch_name ON branch(name)
- Status/enum: is_active
- Audit: edits/deactivations must write AuditLog

3. department

- Purpose: Organizational departments; optionally associated with a Branch.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - branch_id uuid NULL -- optional association
  - code text NOT NULL
  - name text NOT NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
  - branch_id -> branch(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code) -- company-scoped department code
- Indexes:
  - idx_department_company ON department(company_id)
  - idx_department_branch ON department(branch_id)
- Status/enum: is_active
- Audit: deactivation must be audited

4. position

- Purpose: Job/role definitions within a Company.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - code text NOT NULL
  - title text NOT NULL
  - grade text NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code) -- company-scoped position code
- Indexes:
  - idx_position_company ON position(company_id)
  - idx_position_code ON position(company_id, code)
- Status/enum: is_active
- Audit: position changes must be auditable

5. employee

- Purpose: Employment master data (distinct from authentication User).
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - employee_number text NULL -- optional HR identifier
  - first_name text NOT NULL
  - last_name text NOT NULL
  - email text NULL -- contact; do not use as auth key
  - branch_id uuid NULL
  - department_id uuid NULL
  - position_id uuid NULL
  - employment_status employee_status NOT NULL DEFAULT 'pending'
  - date_hired date NULL
  - date_terminated date NULL
  - metadata jsonb NULL -- lightweight snapshots if needed
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
  - branch_id -> branch(id) ON DELETE NO ACTION
  - department_id -> department(id) ON DELETE NO ACTION
  - position_id -> position(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, employee_number) -- company-scoped employee number uniqueness (NULLs allowed)
- Indexes:
  - idx_employee_company ON employee(company_id)
  - idx_employee_branch ON employee(branch_id)
  - idx_employee_department ON employee(department_id)
  - idx_employee_status ON employee(employment_status)
- Status/enum: employment_status (see enums section)
- Note: Employee employment lifecycle is represented by employment_status, date_hired, and date_terminated. The `employee` table intentionally does NOT use an `is_active` flag as the authoritative lifecycle marker. User authentication lifecycle is represented separately by `user.is_active`.
- Audit: all changes must be recorded in AuditLog. Historical attendance must remain queryable even if employee or master data becomes inactive.

6. user

- Purpose: Authentication and authorization identity separate from Employee.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - employee_id uuid NULL -- optional link to employee
  - email text NOT NULL
  - username text NULL
  - password_hash text NOT NULL
  - is_active boolean NOT NULL DEFAULT true
  - last_login_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - employee_id -> employee(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(email) -- global
  - Partial unique (documented below): UNIQUE(employee_id) WHERE is_active = true
    - This enforces at most one active User per Employee (v1 invariant)
- Indexes:
  - idx_user_email ON user(email)
  - idx_user_employee ON user(employee_id)
  - idx_user_active ON user(is_active)
- Notes on partial unique index:
  - Create: CREATE UNIQUE INDEX ux_user_employee_active ON "user" (employee_id) WHERE (is_active);
  - Purpose: protect business rule that an employee may have at most one active User account.
- Audit: user creation, role assignments, and deactivations must be recorded in AuditLog

7. role

- Purpose: Company-scoped role for authorization
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - name text NOT NULL
  - code text NOT NULL
  - description text NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code) -- per-company role code uniqueness
- Indexes:
  - idx_role_company ON role(company_id)
- Audit: role changes and deletions should be audited; prefer soft-delete

8. permission

- Purpose: Globally-scoped permission primitives
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - name text NOT NULL
  - code text NOT NULL
  - description text NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Unique constraints:
  - UNIQUE(code) -- global permission code
- Indexes:
  - idx_permission_code ON permission(code)
- Audit: permission changes should be audited

9. user_role (join table)

- Purpose: Many-to-many mapping of Users to Roles (explicit join)
- Primary key: composite (user_id, role_id)
- Columns:
  - user_id uuid NOT NULL
  - role_id uuid NOT NULL
  - assigned_at timestamptz NOT NULL DEFAULT now()
  - assigned_by_user_id uuid NULL
- Foreign keys:
  - user_id -> user(id) ON DELETE NO ACTION
  - role_id -> role(id) ON DELETE NO ACTION
  - assigned_by_user_id -> user(id) ON DELETE NO ACTION
- Unique constraints:
  - PRIMARY KEY (user_id, role_id)
- Indexes:
  - idx_user_role_user ON user_role(user_id)
  - idx_user_role_role ON user_role(role_id)
- Audit: role assignment events should write AuditLog entries

10. role_permission (join table)

- Purpose: Many-to-many mapping of Roles to Permissions
- Primary key: composite (role_id, permission_id)
- Columns:
  - role_id uuid NOT NULL
  - permission_id uuid NOT NULL
  - granted_at timestamptz NOT NULL DEFAULT now()
  - granted_by_user_id uuid NULL
- Foreign keys:
  - role_id -> role(id) ON DELETE NO ACTION
  - permission_id -> permission(id) ON DELETE NO ACTION
  - granted_by_user_id -> user(id) ON DELETE NO ACTION
- Unique constraints:
  - PRIMARY KEY (role_id, permission_id)
- Indexes:
  - idx_role_permission_role ON role_permission(role_id)
  - idx_role_permission_permission ON role_permission(permission_id)
- Audit: changes must be audited

11. work_location

- Purpose: Physical or logical worksite where AttendanceEvents may be recorded; belongs to Company and optionally Branch
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - branch_id uuid NULL
  - code text NOT NULL
  - name text NOT NULL
  - address text NULL
  - latitude numeric(10,7) NULL
  - longitude numeric(10,7) NULL
  - timezone text NULL -- optional override of company timezone (IANA)
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - metadata jsonb NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
  - branch_id -> branch(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code)
- Indexes:
  - idx_worklocation_company ON work_location(company_id)
  - idx_worklocation_geo ON work_location(latitude, longitude)
- Audit: edits and deactivations must be audited

12. shift

- Purpose: Defines expected working hours and rules. Stored as local times relative to Company timezone.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - code text NOT NULL
  - name text NOT NULL
  - start_time time NOT NULL -- local time (company tz)
  - end_time time NOT NULL -- local time (company tz)
  - grace_minutes integer NULL
  - break_periods jsonb NULL -- optional array of breaks
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code)
- Indexes:
  - idx_shift_company ON shift(company_id)
- Audit: shift edits and deprecation must be audited

13. shift_assignment

- Purpose: Assign a shift to an employee for a date range (recurring or temporary assignment)
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - employee_id uuid NOT NULL
  - shift_id uuid NOT NULL
  - start_date date NOT NULL
  - end_date date NULL -- NULL may mean open-ended
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - employee_id -> employee(id) ON DELETE NO ACTION
  - shift_id -> shift(id) ON DELETE NO ACTION
- Unique constraints:
  - none at this level; application must enforce that active ShiftAssignment date ranges do not overlap for the same employee unless an explicit replacement operation resolves the previous assignment. For v1 this invariant is enforced at the application/service transaction layer.
- Indexes:
  - idx_shift_assignment_emp ON shift_assignment(employee_id, start_date, end_date)
  - idx_shift_assignment_shift ON shift_assignment(shift_id)
- Audit: assignment changes must be audited; do not hard-delete historical assignments

14. work_schedule

- Purpose: Date-specific expected schedule for an employee (one row per employee + schedule_date per planned day)
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - employee_id uuid NOT NULL
  - shift_id uuid NOT NULL
  - schedule_date date NOT NULL
  - status work_schedule_status NOT NULL DEFAULT 'scheduled'
  - notes text NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - employee_id -> employee(id) ON DELETE NO ACTION
  - shift_id -> shift(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(employee_id, schedule_date) -- (recommended) one schedule per employee per date
- Indexes:
  - idx_workschedule_emp_date ON work_schedule(employee_id, schedule_date) -- supports lookups by employee and date
  - idx_workschedule_date ON work_schedule(schedule_date)
- Status/enum: work_schedule_status
- Audit: schedule creations/changes must be audited

15. attendance

- Purpose: Daily attendance aggregate per employee/date. Stores high-level daily status and optional reference to the assigned WorkSchedule.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - employee_id uuid NOT NULL
  - work_date date NOT NULL
  - status attendance_status NOT NULL DEFAULT 'draft'
  - work_schedule_id uuid NULL -- optional link to work_schedule
  - metadata jsonb NULL -- summary or denormalized snapshot
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - employee_id -> employee(id) ON DELETE NO ACTION
  - work_schedule_id -> work_schedule(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(employee_id, work_date) -- enforces one attendance aggregate per employee/date (v1 invariant)
- Indexes:
  - idx_attendance_emp_date ON attendance(employee_id, work_date) -- critical for daily queries
  - idx_attendance_work_date ON attendance(work_date)
  - idx_attendance_status ON attendance(status)
- Status/enum: attendance_status
- Audit: attendance creation/changes ideally have AuditLog entries; original event history preserved via AttendanceEvent
- Note: Do not hard-delete attendance rows. Corrections are modeled in attendance_correction and attendance_event.

16. attendance_event

- Purpose: Timestamped evidence events (clock-in/out etc.) belonging to an Attendance aggregate. Append-only.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - attendance_id uuid NOT NULL
  - event_type attendance_event_type NOT NULL
  - occurred_at timestamptz NOT NULL -- stored in UTC
  - latitude numeric(10,7) NULL
  - longitude numeric(10,7) NULL
  - accuracy numeric NULL
  - work_location_id uuid NULL -- optional
  - device_id uuid NULL -- optional
  - evidence_reference text NULL -- URL or object key; do NOT store binary
  - face_verified boolean NULL
  - face_match_score numeric(5,4) NULL -- valid range 0.0000..1.0000 (application must validate)
  - metadata jsonb NULL
  - created_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - attendance_id -> attendance(id) ON DELETE NO ACTION
  - work_location_id -> work_location(id) ON DELETE NO ACTION
  - device_id -> device(id) ON DELETE NO ACTION
- Unique constraints:
  - none; multiple events allowed per attendance
- Indexes:
  - idx_attendevent_attendance ON attendance_event(attendance_id)
  - idx_attendevent_occurred_at ON attendance_event(attendance_id, occurred_at)
  - idx_attendevent_event_type ON attendance_event(event_type)
- Status/enum: attendance_event_type
- Audit considerations:
  - attendance_event is append-only. The application must not update or delete events. DB-level protections (policies or triggers) may be added later; initial enforcement expected at application level.
  - Evidence must be stored as references (e.g., S3 keys) in evidence_reference or metadata.

17. attendance_correction

- Purpose: Record a correction request for an existing Attendance aggregate. Does NOT duplicate Attendance.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - attendance_id uuid NOT NULL
  - corrected_values jsonb NOT NULL -- only changed fields or suggested new values
  - reason text NULL
  - requested_by_user_id uuid NOT NULL
  - approved_by_user_id uuid NULL
  - status attendance_correction_status NOT NULL DEFAULT 'pending'
  - created_at timestamptz NOT NULL DEFAULT now()
  - decided_at timestamptz NULL
- Foreign keys:
  - attendance_id -> attendance(id) ON DELETE NO ACTION
  - requested_by_user_id -> user(id) ON DELETE NO ACTION
  - approved_by_user_id -> user(id) ON DELETE NO ACTION
- Unique constraints:
  - none
- Indexes:
  - idx_attendance_correction_attendance ON attendance_correction(attendance_id)
  - idx_attendance_correction_status ON attendance_correction(status)
- Status/enum: attendance_correction_status
- Audit: corrections must generate AuditLog entries; approved corrections should record who approved and when. Corrections do not alter Attendance in-place without an auditable process.

18. leave_type

- Purpose: Master data describing leave categories for a Company.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - company_id uuid NOT NULL
  - code text NOT NULL
  - name text NOT NULL
  - description text NULL
  - is_paid boolean NOT NULL DEFAULT false
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - company_id -> company(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(company_id, code)
- Indexes:
  - idx_leavetype_company ON leave_type(company_id)
- Audit: changes must be audited

19. leave_request

- Purpose: Transactional leave application for an Employee.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - employee_id uuid NOT NULL
  - leave_type_id uuid NOT NULL
  - start_date date NOT NULL
  - end_date date NOT NULL
  - number_of_days numeric(6,2) NOT NULL
  - status leave_request_status NOT NULL DEFAULT 'draft'
  - created_by_user_id uuid NOT NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - employee_id -> employee(id) ON DELETE NO ACTION
  - leave_type_id -> leave_type(id) ON DELETE NO ACTION
  - created_by_user_id -> user(id) ON DELETE NO ACTION
- Unique constraints:
  - none
- Indexes:
  - idx_leavereq_emp_dates ON leave_request(employee_id, start_date, end_date)
  - idx_leavereq_status ON leave_request(status)
- Status/enum: leave_request_status
- Audit: request lifecycle must be audited; ApprovalRequest references this table

20. approval_request

- Purpose: Generic approval holder for specific subjects; replaces unsafe polymorphic subject.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - leave_request_id uuid NULL
  - attendance_correction_id uuid NULL
  - status approval_status NOT NULL DEFAULT 'pending'
  - created_by_user_id uuid NOT NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - leave_request_id -> leave_request(id) ON DELETE NO ACTION
  - attendance_correction_id -> attendance_correction(id) ON DELETE NO ACTION
  - created_by_user_id -> user(id) ON DELETE NO ACTION
- Required CHECK constraint:
  - CHECK ((leave_request_id IS NOT NULL)::int + (attendance_correction_id IS NOT NULL)::int = 1)
    - Ensures exactly one subject is populated.
- Unique constraints:
  - UNIQUE(leave_request_id) -- each LeaveRequest may have at most one ApprovalRequest in v1
  - UNIQUE(attendance_correction_id) -- each AttendanceCorrection may have at most one ApprovalRequest in v1
- Indexes:
  - idx_approvalreq_leave ON approval_request(leave_request_id)
  - idx_approvalreq_attcorr ON approval_request(attendance_correction_id)
  - idx_approvalreq_status ON approval_request(status)
- Status/enum: approval_status
- Audit: approval request lifecycle must be fully audited; ApprovalSteps contain per-step decisions

21. approval_step

- Purpose: Ordered approval steps belonging to an ApprovalRequest supporting multi-step workflows.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - approval_request_id uuid NOT NULL
  - step_order integer NOT NULL -- 1-based ordering
  - reviewer_user_id uuid NULL -- optional explicit reviewer
  - reviewer_role_id uuid NULL -- optional role-based reviewer
  - status approval_step_status NOT NULL DEFAULT 'pending'
  - decided_by_user_id uuid NULL
  - decided_at timestamptz NULL
  - notes text NULL
  - created_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - approval_request_id -> approval_request(id) ON DELETE NO ACTION
  - reviewer_user_id -> user(id) ON DELETE NO ACTION
  - reviewer_role_id -> role(id) ON DELETE NO ACTION
  - decided_by_user_id -> user(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(approval_request_id, step_order) -- enforces ordering uniqueness within request
- Indexes:
  - idx_approvalstep_request ON approval_step(approval_request_id, step_order)
  - idx_approvalstep_status ON approval_step(status)
- Status/enum: approval_step_status
- Audit: each step decision must be recorded in AuditLog and include step_order and decision metadata

Approval workflow source of truth:

- ApprovalRequest and ApprovalStep are the authoritative workflow state. LeaveRequest.status and AttendanceCorrection.status are current-state projections maintained by the approval/application service and must NOT be changed directly in a way that bypasses the approval workflow.
- All approval status transitions must occur inside database transaction boundaries that atomically update ApprovalRequest/ApprovalStep state, write AuditLog entries, and update any projected status fields on LeaveRequest or AttendanceCorrection. Application services are responsible for enforcing these transactional invariants.

22. audit_log

- Purpose: Append-only audit trail for traceability. Must capture sufficient context to reconstruct changes.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - actor_user_id uuid NULL -- nullable for system actions
  - entity_type text NOT NULL -- string name of table/entity
  - entity_id uuid NULL -- referenced entity id (nullable for broad events)
  - action text NOT NULL -- e.g., 'create', 'update', 'delete', 'approve', 'login'
  - occurred_at timestamptz NOT NULL DEFAULT now()
  - delta jsonb NULL -- structured changed values or payload
  - correlation_id uuid NULL -- groups related events
  - request_id text NULL -- request trace id (from HTTP gateway/proxy; not required to be UUID)
  - ip_address text NULL
  - user_agent text NULL
- Foreign keys:
  - actor_user_id -> user(id) ON DELETE NO ACTION
- Unique constraints:
  - none
- Indexes:
  - idx_audit_entity_time ON audit_log(entity_type, entity_id, occurred_at)
  - idx_audit_occurred_at ON audit_log(occurred_at)
- Audit: table is append-only. Application should insert audit rows in the same DB transaction as the state change when possible.

23. device

- Purpose: Platform/future entity representing devices used to record attendance events.
- Primary key: id uuid PK DEFAULT gen_random_uuid()
- Columns:
  - id uuid PK NOT NULL
  - work_location_id uuid NULL
  - device_identifier text NOT NULL -- serial or external ID
  - model text NULL
  - metadata jsonb NULL
  - is_active boolean NOT NULL DEFAULT true
  - deleted_at timestamptz NULL
  - created_at timestamptz NOT NULL DEFAULT now()
  - updated_at timestamptz NOT NULL DEFAULT now()
- Foreign keys:
  - work_location_id -> work_location(id) ON DELETE NO ACTION
- Unique constraints:
  - UNIQUE(device_identifier) -- globally unique device id
- Indexes:
  - idx_device_worklocation ON device(work_location_id)
- Audit: device registration and decommission must be audited

Indexes and query support explanation (selected highlights)

- attendance: idx_attendance_emp_date (employee_id, work_date)
  - Supports queries: "get attendance record(s) for employee X for date Y", daily reports, and joins to events.
- attendance_event: idx_attendevent_attendance (attendance_id) and idx_attendevent_attendance_occurred_at
  - Supports queries: "list events for an attendance aggregate sorted by occurred_at", compute first clock_in and last clock_out.
- work_schedule: idx_workschedule_emp_date (employee_id, schedule_date)
  - Supports queries: "get expected schedule for employee X on date Y" for UI and attendance reconciliation.
- leave_request: idx_leavereq_emp_dates (employee_id, start_date, end_date)
  - Supports queries: "find leave requests for employee X overlapping a date range".
- audit_log: idx_audit_entity_time (entity_type, entity_id, occurred_at)
  - Supports queries: "get change history for entity X" and time-windowed audit queries.
- user: partial unique index ux_user_employee_active
  - Supports enforcement of "at most one active User per Employee" in the DB layer.

Unique constraints and the invariants they protect

- company.code UNIQUE -> ensures unique tenant code
- (company_id, code) UNIQUE on branch/department/position/role/work_location/leave_type/shift -> ensures unique business codes inside a company
- user.email UNIQUE -> ensures global user identity by email
- ux_user_employee_active UNIQUE (employee_id) WHERE is_active -> enforces "one active User per Employee"
- attendance UNIQUE(employee_id, work_date) -> enforces daily aggregate uniqueness per employee
- role_permission, user_role composite PKs -> prevents duplicate assignments

Foreign key list with ON DELETE behavior

- branch.company_id -> company.id ON DELETE NO ACTION
- department.company_id -> company.id ON DELETE NO ACTION
- department.branch_id -> branch.id ON DELETE NO ACTION
- position.company_id -> company.id ON DELETE NO ACTION
- employee.company_id -> company.id ON DELETE NO ACTION
- employee.branch_id -> branch.id ON DELETE NO ACTION
- employee.department_id -> department.id ON DELETE NO ACTION
- employee.position_id -> position.id ON DELETE NO ACTION
- user.employee_id -> employee.id ON DELETE NO ACTION
- role.company_id -> company.id ON DELETE NO ACTION
- work_location.company_id -> company.id ON DELETE NO ACTION
- work_location.branch_id -> branch.id ON DELETE NO ACTION
- shift.company_id -> company.id ON DELETE NO ACTION
- shift_assignment.employee_id -> employee.id ON DELETE NO ACTION
- shift_assignment.shift_id -> shift.id ON DELETE NO ACTION
- work_schedule.employee_id -> employee.id ON DELETE NO ACTION
- work_schedule.shift_id -> shift.id ON DELETE NO ACTION
- attendance.employee_id -> employee.id ON DELETE NO ACTION
- attendance.work_schedule_id -> work_schedule.id ON DELETE NO ACTION
- attendance_event.attendance_id -> attendance.id ON DELETE NO ACTION
- attendance_event.work_location_id -> work_location.id ON DELETE NO ACTION
- attendance_event.device_id -> device.id ON DELETE NO ACTION
- attendance_correction.attendance_id -> attendance.id ON DELETE NO ACTION
- attendance_correction.requested_by_user_id -> user.id ON DELETE NO ACTION
- attendance_correction.approved_by_user_id -> user.id ON DELETE NO ACTION
- leave_type.company_id -> company.id ON DELETE NO ACTION
- leave_request.employee_id -> employee.id ON DELETE NO ACTION
- leave_request.leave_type_id -> leave_type.id ON DELETE NO ACTION
- leave_request.created_by_user_id -> user.id ON DELETE NO ACTION
- approval_request.leave_request_id -> leave_request.id ON DELETE NO ACTION
- approval_request.attendance_correction_id -> attendance_correction.id ON DELETE NO ACTION
- approval_request.created_by_user_id -> user.id ON DELETE NO ACTION
- approval_step.approval_request_id -> approval_request.id ON DELETE NO ACTION
- approval_step.reviewer_user_id -> user.id ON DELETE NO ACTION
- approval_step.reviewer_role_id -> role.id ON DELETE NO ACTION
- approval_step.decided_by_user_id -> user.id ON DELETE NO ACTION
- audit_log.actor_user_id -> user.id ON DELETE NO ACTION
- role_permission.role_id -> role.id ON DELETE NO ACTION
- role_permission.permission_id -> permission.id ON DELETE NO ACTION
- user_role.user_id -> user.id ON DELETE NO ACTION
- user_role.role_id -> role.id ON DELETE NO ACTION
- device.work_location_id -> work_location.id ON DELETE NO ACTION

Notes on ON DELETE: using NO ACTION/RESTRICT protects historical transactional integrity. If a master must be removed, the recommended flow is:

- mark the master as `is_active = false` and set `deleted_at` (audit this event),
- optionally update referencing rows to denormalized snapshot fields if necessary.

Cross-company consistency:
All company-scoped references must belong to the same Company as the owning entity. Examples:

- Employee.branch_id must reference a Branch belonging to Employee.company_id.
- Employee.department_id must reference a Department belonging to Employee.company_id.
- Employee.position_id must reference a Position belonging to Employee.company_id.
- WorkLocation.branch_id must reference a Branch belonging to WorkLocation.company_id.
- ShiftAssignment.shift_id must reference a Shift belonging to Employee.company_id.
- WorkSchedule.shift_id must reference a Shift belonging to Employee.company_id.

For v1 this invariant is enforced at the application/service transaction level rather than with composite foreign keys. Services must validate and enforce cross-company consistency within the same transaction that creates or updates the referencing entity.

Enum definitions (PostgreSQL ENUM examples)

- CREATE TYPE employee_status AS ENUM ('pending','active','on_leave','suspended','terminated','retired');
- CREATE TYPE attendance_status AS ENUM ('draft','present','absent','partial','corrected');
- CREATE TYPE attendance_event_type AS ENUM ('clock_in','clock_out','break_start','break_end','manual_entry','system_sync');
- CREATE TYPE attendance_correction_status AS ENUM ('pending','approved','rejected','cancelled');
- CREATE TYPE work_schedule_status AS ENUM ('scheduled','confirmed','cancelled','exception');
- CREATE TYPE leave_request_status AS ENUM ('draft','pending','approved','rejected','cancelled');
- CREATE TYPE approval_status AS ENUM ('pending','in_progress','approved','rejected','cancelled');
- CREATE TYPE approval_step_status AS ENUM ('pending','approved','rejected','skipped');

Implementation guidance for Prisma (notes)

- PostgreSQL `uuid` -> Prisma: `String @db.Uuid`
- PostgreSQL `timestamptz` -> Prisma: `DateTime @db.Timestamptz(6)`
- PostgreSQL `date` -> Prisma: `DateTime @db.Date`
- PostgreSQL `time` -> Prisma: `DateTime @db.Time(0)` (or appropriate precision)
- PostgreSQL `numeric` -> Prisma: `Decimal` with `@db.Decimal(precision, scale)` (choose precision/scale per column)
- For partial unique indexes (e.g., user.employee_id where is_active), Prisma migrations require raw SQL to create partial unique indexes; include the raw SQL in the migration steps.
- Use explicit join models for `user_role` and `role_permission` with `@@id([user_id, role_id])` composite primary keys in Prisma.

Data retention and audit

- AuditLog must be append-only. Prefer application to write AuditLog entries in the same DB transaction as the change. For added safety, consider DB-level trigger that logs changes from audited tables into audit_log, but application-level auditing is acceptable for v1.

Migration Notes

- pgcrypto / gen_random_uuid():
  - Ensure the `pgcrypto` extension is available in the target DB. Use: `CREATE EXTENSION IF NOT EXISTS pgcrypto;`
  - Use `gen_random_uuid()` as the DB default for `uuid` columns.
- Partial unique indexes:
  - Example: `CREATE UNIQUE INDEX ux_user_employee_active ON "user" (employee_id) WHERE is_active;`
  - Prisma migrations require raw SQL to create partial unique indexes; include raw migration step.
- CHECK constraint for ApprovalRequest subject:
  - Implement: `ALTER TABLE approval_request ADD CONSTRAINT chk_approval_single_subject CHECK (((leave_request_id IS NOT NULL)::int + (attendance_correction_id IS NOT NULL)::int) = 1);`
  - This enforces exactly one subject is present at DB level.
- Append-only audit strategy:
  - Application should insert into `audit_log` in the same transaction as the state change.
  - Optionally, create DB triggers that reject DELETEs on audited tables or write audit rows automatically. For v1 prefer application-driven audit to keep implementation simple.
- Timezone data:
  - Company.timezone should be validated to an IANA timezone string by the application on write.
- Evidence references:
  - Do NOT store image binaries. Use `evidence_reference` to store an object-storage key/reference (for example: `attendance/2026/08/10/<event-id>.jpg`). Signed URLs or temporary access tokens must be generated by the API/service layer when evidence is accessed; store only stable object keys or metadata in the DB.

Open Decisions (genuinely unresolved)

- Snapshot denormalization policy: whether transactional records (attendance, leave_request) must store denormalized master name/code fields (e.g., department_name_at_time). The schema supports `metadata jsonb` to capture snapshots; final decision left to product.
- Enforcing append-only at DB level: application will enforce append-only for AttendanceEvent and AuditLog for v1. Whether to add DB-level protections (triggers/permissions) can be decided during deployment.
- updated_at management: prefer application-managed `updated_at` for clarity; adding DB triggers to auto-set `updated_at = now()` on UPDATE is optional.

Appendix: Example critical SQL snippets (for migrations)

- Enable pgcrypto
  - CREATE EXTENSION IF NOT EXISTS pgcrypto;
- Partial unique index for user→employee
  - CREATE UNIQUE INDEX ux_user_employee_active ON "user" (employee_id) WHERE (is_active);
- ApprovalRequest constraints
  - ALTER TABLE approval_request ADD CONSTRAINT chk_approval_single_subject CHECK (((leave_request_id IS NOT NULL)::int + (attendance_correction_id IS NOT NULL)::int) = 1);
  - ALTER TABLE approval_request ADD CONSTRAINT ux_approvalrequest_unique_leave UNIQUE (leave_request_id);
  - ALTER TABLE approval_request ADD CONSTRAINT ux_approvalrequest_unique_attcorr UNIQUE (attendance_correction_id);
- Attendance unique constraint (if not created inline)
  - ALTER TABLE attendance ADD CONSTRAINT ux_attendance_emp_date UNIQUE (employee_id, work_date);

Concluding guidance
This blueprint is intentionally concrete and conservative to preserve historical integrity and auditability while remaining pragmatic for Prisma + PostgreSQL implementation. When translating to prisma/schema.prisma:

- PostgreSQL `uuid` -> Prisma: `String @db.Uuid` (use `@default(dbgenerated('gen_random_uuid()'))` or application-provided UUIDs).
- PostgreSQL `timestamptz` -> Prisma: `DateTime @db.Timestamptz(6)`.
- PostgreSQL `date` -> Prisma: `DateTime @db.Date`.
- PostgreSQL `time` -> Prisma: `DateTime @db.Time(0)` (or appropriate precision where needed).
- PostgreSQL `numeric` -> Prisma: `Decimal` with `@db.Decimal(precision, scale)` per-column.
- Implement join tables as explicit Prisma models with composite `@@id([field1, field2])`.
- Add raw SQL migration steps for `pgcrypto`, partial unique indexes (e.g., user.employee_id WHERE is_active), and the `approval_request` CHECK constraint.

If any clarification is required for a specific Prisma mapping or if a DB trigger-based approach is preferred for `updated_at` or append-only enforcement, indicate which choice to finalize and this blueprint will be updated to include exact migration SQL and Prisma migration annotations.

## P001 Acceptance Criteria

The P001-D blueprint is considered complete when the following are defined and reviewable:

- All 23 tables from the approved domain model are defined with purpose and columns.
- Primary keys (UUID) and required foreign key relationships are specified for every table.
- ON DELETE behavior is defined (NO ACTION/RESTRICT for HR transactional data).
- Business unique constraints (company-scoped codes, user email uniqueness, attendance uniqueness, approval subject uniqueness, user->employee partial uniqueness) are defined.
- Required indexes for common queries are defined (attendance employee+work_date, work_schedule employee+schedule_date, leave_request employee+date ranges, audit_log entity+timestamp, etc.).
- Enum types and permissible values are defined for employment, attendance, approval, and workflow statuses.
- ApprovalRequest subject integrity is enforced (CHECK constraint + UNIQUE subject constraint per subject type in v1).
- Audit requirements are defined (append-only audit_log, fields captured, transaction-write guidance).
- Historical preservation rules are documented (soft-delete for masters, no hard deletes for transactional data, corrections as separate records).
- Timezone rules are defined (company.timezone required, optional work_location.timezone override, timestamps in UTC).
- Attendance event evidence rules are defined (evidence_reference stores object-storage keys, no binary storage, signed URLs generated outside the DB).
- Cross-company consistency invariant is documented (company-scoped references must match owning entity company_id and enforced in service transactions for v1).
- Prisma type mappings for UUID, timestamptz, date, time, and numeric/decimal are documented.

Do not introduce new domain entities or change the approved architecture in this blueprint. Any remaining open decisions must be resolved before generating migration SQL or a Prisma schema.
