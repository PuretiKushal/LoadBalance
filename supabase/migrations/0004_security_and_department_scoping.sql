-- LoadBalance production hardening and scheduling integrity.
-- Existing time slots are currently global. This migration scopes them to a
-- department. It refuses to guess ownership if timetable entries already
-- reference the global slots; that case needs an explicit per-department map.

alter table public.sections
  add column if not exists year integer not null default 1
  check (year between 1 and 4);

alter table public.time_slots
  add column if not exists department_id uuid references public.departments(id) on delete cascade;

do $$
declare
  seed_department uuid;
  department_row record;
begin
  if exists (select 1 from public.time_slots where department_id is null) then
    if exists (select 1 from public.timetable_entries) then
      raise exception 'Cannot automatically scope legacy time slots: timetable_entries already reference global slot IDs. Map these records per department before applying this migration.';
    end if;

    select id into seed_department
    from public.departments
    order by created_at, id
    limit 1;

    if seed_department is null then
      raise exception 'Cannot scope legacy time slots because no departments exist.';
    end if;

    update public.time_slots
      set department_id = seed_department
      where department_id is null;

    -- Preserve the existing slot grid for every other department while
    -- giving each department independent row IDs and independent edits.
    for department_row in
      select id from public.departments where id <> seed_department
    loop
      insert into public.time_slots
        (department_id, day_of_week, start_time, end_time, slot_type)
      select department_row.id, day_of_week, start_time, end_time, slot_type
      from public.time_slots
      where department_id = seed_department;
    end loop;
  end if;
end $$;

alter table public.time_slots
  alter column department_id set not null;

create index if not exists time_slots_department_id_idx
  on public.time_slots(department_id);

-- A normal authenticated user may edit their own non-privileged profile
-- fields, but cannot promote themselves, move departments, or grant
-- coordinator privileges. Trusted server-side service-role operations
-- (registration and the validated coordinator action) remain able to do so.
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and (
       new.role is distinct from old.role
       or new.department_id is distinct from old.department_id
       or new.is_coordinator is distinct from old.is_coordinator
       or new.coordinator_section_id is distinct from old.coordinator_section_id
     ) then
    raise exception 'Protected profile fields can only be changed by trusted server operations'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_privileges on public.profiles;
create trigger protect_profile_privileges
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- Account creation is performed by trusted server actions with the service role.
-- Do not let an authenticated HOD insert arbitrary profiles or self-assign admin.
drop policy if exists "profiles: HOD can insert within own department" on public.profiles;

drop policy if exists "profiles: update own row only" on public.profiles;
create policy "profiles: update own non-privileged fields"
  on public.profiles
  for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- Faculty/course qualifications must belong to the HOD's department on
-- both insert and update. Checking only is_hod() allowed cross-department
-- writes from any HOD account.
drop policy if exists "faculty_courses: HOD writes" on public.faculty_courses;
create policy "faculty_courses: HOD writes within own department"
  on public.faculty_courses
  for all
  using (
    is_hod()
    and exists (
      select 1 from public.courses c
      where c.id = course_id
        and c.department_id = current_department_id()
    )
    and (
      section_id is null
      or exists (
        select 1 from public.sections s
        where s.id = section_id
          and s.department_id = current_department_id()
      )
    )
  )
  with check (
    is_hod()
    and exists (
      select 1 from public.courses c
      where c.id = course_id
        and c.department_id = current_department_id()
    )
    and (
      section_id is null
      or exists (
        select 1 from public.sections s
        where s.id = section_id
          and s.department_id = current_department_id()
      )
    )
  );

-- Replace global time-slot access with department isolation.
drop policy if exists "time_slots: everyone authenticated can read" on public.time_slots;
drop policy if exists "time_slots: HOD writes" on public.time_slots;

create policy "time_slots: department members can read"
  on public.time_slots
  for select
  using (department_id = current_department_id());

create policy "time_slots: HOD writes within own department"
  on public.time_slots
  for all
  using (is_hod() and department_id = current_department_id())
  with check (is_hod() and department_id = current_department_id());

-- Keep helper functions callable by authenticated users for RLS policies,
-- but ensure their SECURITY DEFINER execution has a fixed search_path.
alter function public.current_profile_id() set search_path = public, pg_temp;
alter function public.current_user_role() set search_path = public, pg_temp;
alter function public.current_department_id() set search_path = public, pg_temp;
alter function public.is_hod() set search_path = public, pg_temp;
alter function public.coordinates_section(uuid) set search_path = public, pg_temp;
