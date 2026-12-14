-- Never delete a permanent account if it was ever linked to a demo tenant.
create or replace function public.reset_demo_department(p_department_id uuid, p_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.departments d
    join public.profiles p on p.department_id = d.id
    where d.id = p_department_id and d.is_demo = true and p.id = p_owner_id
  ) then
    raise exception 'Demo workspace not found for this account' using errcode = '42501';
  end if;

  delete from public.notifications
    where user_id in (select id from public.profiles where department_id = p_department_id);
  delete from public.audit_logs
    where actor_id in (select id from public.profiles where department_id = p_department_id);
  delete from public.ai_conversations
    where user_id in (select id from public.profiles where department_id = p_department_id);
  delete from public.exports
    where user_id in (select id from public.profiles where department_id = p_department_id);

  delete from public.leave_requests
    where request_id in (
      select r.id from public.requests r
      join public.profiles p on p.id = r.requester_id
      where p.department_id = p_department_id
    );
  delete from public.simulations
    where base_version_id in (select id from public.plan_versions where department_id = p_department_id)
       or request_id in (
         select r.id from public.requests r
         join public.profiles p on p.id = r.requester_id
         where p.department_id = p_department_id
       );
  delete from public.requests
    where requester_id in (select id from public.profiles where department_id = p_department_id);

  delete from public.timetable_entries
    where plan_version_id in (select id from public.plan_versions where department_id = p_department_id);
  delete from public.workload_entries
    where plan_version_id in (select id from public.plan_versions where department_id = p_department_id);
  delete from public.plan_versions where department_id = p_department_id;
  delete from public.faculty_courses
    where faculty_id in (select id from public.profiles where department_id = p_department_id)
       or course_id in (select id from public.courses where department_id = p_department_id);

  update public.profiles
    set coordinator_section_id = null
    where department_id = p_department_id;
  delete from public.sections where department_id = p_department_id;
  delete from public.courses where department_id = p_department_id;
  delete from public.rooms where department_id = p_department_id;
  delete from public.time_slots where department_id = p_department_id;

  update public.departments set hod_id = null where id = p_department_id;
  update public.profiles
    set department_id = null,
        role = 'hod',
        designation = null,
        is_coordinator = false,
        coordinator_section_id = null,
        full_name = 'Demo HOD',
        phone = null
    where id = p_owner_id and department_id = p_department_id;

  -- Delete only synthetic accounts created by the demo seeder. Preserve any
  -- permanent account that was ever attached to this disposable department.
  delete from auth.users u
    using public.profiles p
    where u.id = p.id
      and p.department_id = p_department_id
      and p.id <> p_owner_id
      and coalesce(u.raw_app_meta_data->>'demo_mode', 'false') = 'true';

  update public.profiles
    set department_id = null,
        is_coordinator = false,
        coordinator_section_id = null
    where department_id = p_department_id and id <> p_owner_id;

  delete from public.departments where id = p_department_id;
end;
$$;

revoke all on function public.reset_demo_department(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reset_demo_department(uuid, uuid) to service_role;
