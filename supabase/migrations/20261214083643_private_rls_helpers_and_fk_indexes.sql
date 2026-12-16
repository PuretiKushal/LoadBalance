-- Keep SECURITY DEFINER RLS helpers out of the exposed public API schema.
-- Existing RLS policy dependencies follow the function OIDs when moved.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

alter function public.current_profile_id() set schema private;
alter function public.current_user_role() set schema private;
alter function public.current_department_id() set schema private;
alter function public.is_hod() set schema private;
alter function public.coordinates_section(uuid) set schema private;

alter function private.current_profile_id() set search_path = public, pg_temp;
alter function private.current_user_role() set search_path = public, pg_temp;
alter function private.current_department_id() set search_path = public, pg_temp;
alter function private.is_hod() set search_path = private, public, pg_temp;
alter function private.coordinates_section(uuid) set search_path = public, pg_temp;

revoke all on function private.current_profile_id() from public, anon;
revoke all on function private.current_user_role() from public, anon;
revoke all on function private.current_department_id() from public, anon;
revoke all on function private.is_hod() from public, anon;
revoke all on function private.coordinates_section(uuid) from public, anon;

grant execute on function private.current_profile_id() to authenticated;
grant execute on function private.current_user_role() to authenticated;
grant execute on function private.current_department_id() to authenticated;
grant execute on function private.is_hod() to authenticated;
grant execute on function private.coordinates_section(uuid) to authenticated;

-- Cover foreign keys used by common joins and deletes. Existing indexes
-- whose leading column already covers a key are left untouched.
create index if not exists ai_conversations_user_id_idx on public.ai_conversations(user_id);
create index if not exists audit_logs_actor_id_idx on public.audit_logs(actor_id);
create index if not exists courses_department_id_idx on public.courses(department_id);
create index if not exists departments_hod_id_idx on public.departments(hod_id);
create index if not exists exports_user_id_idx on public.exports(user_id);
create index if not exists faculty_courses_course_id_idx on public.faculty_courses(course_id);
create index if not exists faculty_courses_section_id_idx on public.faculty_courses(section_id);
create index if not exists plan_versions_approved_by_idx on public.plan_versions(approved_by);
create index if not exists plan_versions_based_on_version_id_idx on public.plan_versions(based_on_version_id);
create index if not exists profiles_coordinator_section_id_idx on public.profiles(coordinator_section_id);
create index if not exists profiles_department_id_idx on public.profiles(department_id);
create index if not exists rooms_department_id_idx on public.rooms(department_id);
create index if not exists sections_coordinator_id_idx on public.sections(coordinator_id);
create index if not exists sections_department_id_idx on public.sections(department_id);
create index if not exists simulations_base_version_id_idx on public.simulations(base_version_id);
create index if not exists simulations_proposed_version_id_idx on public.simulations(proposed_version_id);
create index if not exists simulations_request_id_idx on public.simulations(request_id);
create index if not exists timetable_entries_course_id_idx on public.timetable_entries(course_id);
create index if not exists timetable_entries_room_id_idx on public.timetable_entries(room_id);
create index if not exists timetable_entries_time_slot_id_idx on public.timetable_entries(time_slot_id);
create index if not exists workload_entries_plan_version_id_idx on public.workload_entries(plan_version_id);
