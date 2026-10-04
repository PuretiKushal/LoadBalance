-- ============================================================================
-- LoadBalance / PS-08 — Faculty Workload & Academic Operations Platform
-- Initial schema. Run as a Supabase migration.
--
-- Design notes:
--  * `profiles` extends auth.users (1:1) rather than replacing it — Supabase
--    Auth owns login/session; this table owns app-level identity + role.
--  * A faculty member CAN be a coordinator at the same time (spec 5. "dual
--    dashboard") — that's `profiles.is_coordinator` + `coordinator_section_id`,
--    not a separate role. Role stays HOD/Faculty; coordination is a capability
--    layered on top of a faculty profile.
--  * `workload_entries` is generic (not just teaching) so mentoring, admin
--    duties, and coordination time all count toward the weekly cap, per spec.
--  * `plan_versions` is self-referential (`based_on_version_id`) so a
--    Simulation always points back to the version it was proposed against —
--    this is what makes reject-leaves-published-version-untouched work.
--  * `requests` + `leave_requests` are split 1:1 so the generic request
--    workflow (any type) doesn't carry leave-only columns; leave-specific
--    fields (mandatory, dates) live on the child table.
--  * `simulations.status = 'exception_required'` is the spec's "Exception
--    Required" state for mandatory leave that can't be resolved cleanly —
--    it's a first-class status, not something inferred from conflicts.
-- ============================================================================

-- ---------- enums ----------
create type user_role as enum ('hod', 'faculty', 'admin');
create type designation as enum ('professor', 'associate_professor', 'assistant_professor');
create type course_type as enum ('theory', 'lab');
create type slot_type as enum ('regular', 'lab', 'break');
create type plan_status as enum ('draft', 'proposed', 'published', 'rejected');
create type responsibility_type as enum ('teaching', 'lab', 'mentoring', 'admin', 'coordination');
create type request_type as enum ('leave', 'workload_review', 'duty_swap', 'schedule_conflict');
create type request_status as enum ('pending', 'analyzed', 'simulated', 'approved', 'rejected');
create type simulation_status as enum ('pending', 'valid', 'exception_required', 'rejected');
create type notification_channel as enum ('in_app', 'email', 'whatsapp');
create type notification_status as enum ('pending', 'sent', 'failed');
create type ai_role_context as enum ('faculty_copilot', 'hod_assistant', 'communication_generator');
create type export_type as enum ('pdf_lesson_plan', 'pdf_quiz', 'pdf_assignment', 'pdf_circulation_timetable', 'pptx_slides');

-- ---------- departments ----------
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  hod_id uuid, -- FK added after profiles exists
  access_code text unique not null, -- faculty self-registration code
  created_at timestamptz not null default now()
);

-- ---------- profiles (extends auth.users) ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role user_role not null default 'faculty',
  designation designation,
  department_id uuid references departments(id),
  phone text,
  is_coordinator boolean not null default false,
  coordinator_section_id uuid, -- FK added after sections exists
  created_at timestamptz not null default now()
);

alter table departments add constraint departments_hod_fk
  foreign key (hod_id) references profiles(id);

-- ---------- sections ----------
create table sections (
  id uuid primary key default gen_random_uuid(),
  name text not null, -- e.g. "III AI-A"
  department_id uuid not null references departments(id),
  branch text not null,
  semester int not null,
  academic_year text not null, -- e.g. "2026-27"
  coordinator_id uuid references profiles(id),
  created_at timestamptz not null default now()
);

alter table profiles add constraint profiles_coordinator_section_fk
  foreign key (coordinator_section_id) references sections(id);

-- ---------- courses ----------
create table courses (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  type course_type not null default 'theory',
  required_hours numeric not null,
  department_id uuid not null references departments(id),
  qualification_notes text,
  created_at timestamptz not null default now()
);

-- ---------- faculty_courses (qualification / assignment) ----------
create table faculty_courses (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references profiles(id),
  course_id uuid not null references courses(id),
  section_id uuid references sections(id),
  is_qualified boolean not null default true,
  is_active_assignment boolean not null default false,
  created_at timestamptz not null default now(),
  unique (faculty_id, course_id, section_id)
);

-- ---------- time_slots ----------
create table time_slots (
  id uuid primary key default gen_random_uuid(),
  day_of_week int not null check (day_of_week between 1 and 7), -- 1=Mon .. 7=Sun
  start_time time not null,
  end_time time not null,
  slot_type slot_type not null default 'regular',
  created_at timestamptz not null default now()
);

-- ---------- rooms ----------
create table rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null, -- e.g. 'classroom', 'lab'
  capacity int,
  department_id uuid not null references departments(id),
  created_at timestamptz not null default now()
);

-- ---------- plan_versions (self-referential for simulation lineage) ----------
create table plan_versions (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id),
  version_number int not null,
  status plan_status not null default 'draft',
  based_on_version_id uuid references plan_versions(id),
  effective_from date,
  approved_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (department_id, version_number)
);

-- ---------- timetable_entries ----------
create table timetable_entries (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references plan_versions(id) on delete cascade,
  section_id uuid not null references sections(id),
  course_id uuid not null references courses(id),
  faculty_id uuid not null references profiles(id),
  time_slot_id uuid not null references time_slots(id),
  room_id uuid references rooms(id),
  created_at timestamptz not null default now(),
  unique (plan_version_id, section_id, time_slot_id) -- no double-booking a section's slot
);

-- ---------- workload_limits (spec: Professor 10h, Assoc 16h, Asst 20h) ----------
create table workload_limits (
  designation designation primary key,
  weekly_hours numeric not null
);
insert into workload_limits (designation, weekly_hours) values
  ('professor', 10),
  ('associate_professor', 16),
  ('assistant_professor', 20);

-- ---------- workload_entries (generic — teaching, labs, mentoring, admin, coordination) ----------
create table workload_entries (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references profiles(id),
  plan_version_id uuid not null references plan_versions(id) on delete cascade,
  responsibility_type responsibility_type not null,
  reference_id uuid, -- e.g. points at timetable_entries.id when type='teaching'/'lab'
  weekly_hours numeric not null,
  created_at timestamptz not null default now()
);

-- ---------- requests (generic composer: leave / workload review / duty swap / schedule conflict) ----------
create table requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references profiles(id),
  type request_type not null,
  subject text not null,
  body text not null, -- autofilled formal wording; regenerable/editable, never touches official data
  status request_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- leave_requests (1:1 child of requests) ----------
create table leave_requests (
  request_id uuid primary key references requests(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  mandatory boolean not null default false,
  reason text not null
);

-- ---------- simulations ----------
create table simulations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references requests(id), -- nullable: HOD can simulate without a request
  base_version_id uuid not null references plan_versions(id),
  proposed_version_id uuid references plan_versions(id),
  status simulation_status not null default 'pending',
  conflicts jsonb not null default '[]'::jsonb,
  extra_hours_summary jsonb, -- populated only when status = 'exception_required'
  created_at timestamptz not null default now()
);

-- ---------- notifications ----------
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  event_type text not null, -- e.g. 'LEAVE_APPROVED', 'PLAN_APPROVED', 'DUTY_ASSIGNED'
  channel notification_channel not null,
  status notification_status not null default 'pending',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- audit_logs ----------
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

-- ---------- ai_conversations ----------
create table ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  role_context ai_role_context not null,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- exports (real downloadable artifacts) ----------
create table exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  export_type export_type not null,
  storage_path text not null, -- Supabase Storage object path
  request_context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- indexes for common lookups ----------
create index on timetable_entries (faculty_id);
create index on timetable_entries (section_id);
create index on workload_entries (faculty_id, plan_version_id);
create index on requests (requester_id, status);
create index on notifications (user_id, status);
create index on audit_logs (entity_type, entity_id);

-- ---------- RLS: enabled everywhere, policies to follow in 0002_rls.sql ----------
alter table departments enable row level security;
alter table profiles enable row level security;
alter table sections enable row level security;
alter table courses enable row level security;
alter table faculty_courses enable row level security;
alter table time_slots enable row level security;
alter table rooms enable row level security;
alter table plan_versions enable row level security;
alter table timetable_entries enable row level security;
alter table workload_entries enable row level security;
alter table requests enable row level security;
alter table leave_requests enable row level security;
alter table simulations enable row level security;
alter table notifications enable row level security;
alter table audit_logs enable row level security;
alter table ai_conversations enable row level security;
alter table exports enable row level security;
