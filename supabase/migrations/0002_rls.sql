-- ============================================================================
-- LoadBalance / PS-08 — Row Level Security policies
--
-- Model:
--  * HOD/Admin: full read/write within their own department.
--  * Faculty: read-only on their own workload/timetable/requests; can insert
--    their own requests; official tables (plan_versions, timetable_entries,
--    workload_entries) are read-only for them, never writable — matches spec
--    section 4 "Faculty cannot directly change official workload".
--  * Coordinator: read-only on the full timetable/plan for their own
--    section, regardless of who's assigned to individual slots.
--
-- Helper: profiles.department_id / role / is_coordinator drive everything
-- below via a small set of reusable functions so policies stay short.
-- ============================================================================

-- ---------- helper functions ----------
create or replace function current_profile_id() returns uuid
language sql stable as $$
  select id from profiles where id = auth.uid();
$$;

create or replace function current_user_role() returns user_role
language sql stable as $$
  select role from profiles where id = auth.uid();
$$;

create or replace function current_department_id() returns uuid
language sql stable as $$
  select department_id from profiles where id = auth.uid();
$$;

create or replace function is_hod() returns boolean
language sql stable as $$
  select current_user_role() in ('hod', 'admin');
$$;

create or replace function coordinates_section(sec_id uuid) returns boolean
language sql stable as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and is_coordinator and coordinator_section_id = sec_id
  );
$$;

-- ============================================================================
-- profiles
-- ============================================================================
create policy "profiles: read own or same-department" on profiles
  for select using (
    id = auth.uid() or department_id = current_department_id()
  );

create policy "profiles: update own row only" on profiles
  for update using (id = auth.uid());

create policy "profiles: HOD can insert within own department" on profiles
  for insert with check (is_hod() and department_id = current_department_id());

-- ============================================================================
-- departments
-- ============================================================================
create policy "departments: members can read own department" on departments
  for select using (id = current_department_id());

create policy "departments: HOD can update own department" on departments
  for update using (is_hod() and id = current_department_id());

-- ============================================================================
-- sections
-- ============================================================================
create policy "sections: department members can read" on sections
  for select using (department_id = current_department_id());

create policy "sections: HOD can write within own department" on sections
  for insert with check (is_hod() and department_id = current_department_id());
create policy "sections: HOD can update within own department" on sections
  for update using (is_hod() and department_id = current_department_id());

-- ============================================================================
-- courses / faculty_courses / time_slots / rooms  (department-scoped reads,
-- HOD-only writes)
-- ============================================================================
create policy "courses: department members can read" on courses
  for select using (department_id = current_department_id());
create policy "courses: HOD writes" on courses
  for all using (is_hod() and department_id = current_department_id())
  with check (is_hod() and department_id = current_department_id());

create policy "faculty_courses: department members can read" on faculty_courses
  for select using (
    faculty_id = auth.uid()
    or exists (select 1 from courses c where c.id = course_id and c.department_id = current_department_id())
  );
create policy "faculty_courses: HOD writes" on faculty_courses
  for all using (is_hod()) with check (is_hod());

create policy "time_slots: everyone authenticated can read" on time_slots
  for select using (auth.uid() is not null);
create policy "time_slots: HOD writes" on time_slots
  for all using (is_hod()) with check (is_hod());

create policy "rooms: department members can read" on rooms
  for select using (department_id = current_department_id());
create policy "rooms: HOD writes" on rooms
  for all using (is_hod() and department_id = current_department_id())
  with check (is_hod() and department_id = current_department_id());

-- ============================================================================
-- plan_versions — official plan. Faculty/Coordinator: read-only. HOD: full.
-- ============================================================================
create policy "plan_versions: department members can read" on plan_versions
  for select using (department_id = current_department_id());
create policy "plan_versions: HOD writes" on plan_versions
  for all using (is_hod() and department_id = current_department_id())
  with check (is_hod() and department_id = current_department_id());

-- ============================================================================
-- timetable_entries — Faculty see their own + their section's; Coordinator
-- sees their whole section; HOD sees everything in-department; nobody but
-- HOD writes (this is the "official allocation" data spec 5 says is
-- read-only for faculty).
-- ============================================================================
create policy "timetable_entries: read own, own section, coordinated section, or as HOD" on timetable_entries
  for select using (
    faculty_id = auth.uid()
    or coordinates_section(section_id)
    or exists (
      select 1 from plan_versions pv
      where pv.id = plan_version_id and pv.department_id = current_department_id() and is_hod()
    )
  );
create policy "timetable_entries: HOD writes" on timetable_entries
  for all using (
    is_hod() and exists (
      select 1 from plan_versions pv where pv.id = plan_version_id and pv.department_id = current_department_id()
    )
  )
  with check (
    is_hod() and exists (
      select 1 from plan_versions pv where pv.id = plan_version_id and pv.department_id = current_department_id()
    )
  );

-- ============================================================================
-- workload_entries — Faculty read own only; HOD reads/writes all in-dept.
-- ============================================================================
create policy "workload_entries: read own or as HOD" on workload_entries
  for select using (
    faculty_id = auth.uid()
    or exists (
      select 1 from plan_versions pv
      where pv.id = plan_version_id and pv.department_id = current_department_id() and is_hod()
    )
  );
create policy "workload_entries: HOD writes" on workload_entries
  for all using (
    is_hod() and exists (
      select 1 from plan_versions pv where pv.id = plan_version_id and pv.department_id = current_department_id()
    )
  )
  with check (
    is_hod() and exists (
      select 1 from plan_versions pv where pv.id = plan_version_id and pv.department_id = current_department_id()
    )
  );

-- ============================================================================
-- requests — Faculty: read/write own. HOD: read/write all in-department.
-- ============================================================================
create policy "requests: read own or as HOD of requester's department" on requests
  for select using (
    requester_id = auth.uid()
    or exists (
      select 1 from profiles p where p.id = requester_id and p.department_id = current_department_id() and is_hod()
    )
  );
create policy "requests: faculty can insert own" on requests
  for insert with check (requester_id = auth.uid());
create policy "requests: requester can update own while pending" on requests
  for update using (requester_id = auth.uid() and status = 'pending');
create policy "requests: HOD can update within department" on requests
  for update using (
    is_hod() and exists (
      select 1 from profiles p where p.id = requester_id and p.department_id = current_department_id()
    )
  );

-- ============================================================================
-- leave_requests — inherits access via parent request
-- ============================================================================
create policy "leave_requests: read via parent request access" on leave_requests
  for select using (
    exists (
      select 1 from requests r where r.id = request_id and (
        r.requester_id = auth.uid()
        or exists (select 1 from profiles p where p.id = r.requester_id and p.department_id = current_department_id() and is_hod())
      )
    )
  );
create policy "leave_requests: faculty inserts own" on leave_requests
  for insert with check (
    exists (select 1 from requests r where r.id = request_id and r.requester_id = auth.uid())
  );

-- ============================================================================
-- simulations — HOD only (spec: faculty never simulates)
-- ============================================================================
create policy "simulations: HOD reads/writes within department" on simulations
  for all using (
    is_hod() and exists (
      select 1 from plan_versions pv where pv.id = base_version_id and pv.department_id = current_department_id()
    )
  )
  with check (
    is_hod() and exists (
      select 1 from plan_versions pv where pv.id = base_version_id and pv.department_id = current_department_id()
    )
  );

-- ============================================================================
-- notifications — strictly own. No insert policy for the anon/authenticated
-- role: notifications are only ever created server-side via the
-- service-role client, which bypasses RLS by design and therefore needs no
-- policy at all. Leaving an insert policy here (even a narrow one) would
-- let a regular logged-in user forge notifications for themselves through
-- the client SDK — so intentionally absent, not an oversight.
-- ============================================================================
create policy "notifications: read own" on notifications
  for select using (user_id = auth.uid());

-- ============================================================================
-- audit_logs — HOD reads within department; append-only, service-role-only
-- writes for the same reason as notifications above (no insert policy).
-- ============================================================================
create policy "audit_logs: HOD reads within department" on audit_logs
  for select using (
    is_hod() and exists (
      select 1 from profiles p where p.id = actor_id and p.department_id = current_department_id()
    )
  );

-- ============================================================================
-- ai_conversations — strictly own
-- ============================================================================
create policy "ai_conversations: own only" on ai_conversations
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================================
-- exports — strictly own
-- ============================================================================
create policy "exports: own only" on exports
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
