-- Make demo role changes atomic so profile and section ownership cannot drift.
create or replace function public.switch_demo_role(
  p_owner_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  demo_department_id uuid;
  target_section_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if p_role not in ('hod', 'faculty', 'coordinator') then
    raise exception 'Invalid demo role' using errcode = '22023';
  end if;

  select d.id into demo_department_id
  from public.departments d
  join public.profiles p on p.department_id = d.id
  join auth.users u on u.id = p.id
  where p.id = p_owner_id
    and d.is_demo = true
    and coalesce(u.raw_app_meta_data->>'demo_mode', 'false') = 'true'
  for update of d, p;

  if demo_department_id is null then
    raise exception 'Demo workspace not found for this account' using errcode = '42501';
  end if;

  if p_role = 'coordinator' then
    select s.id into target_section_id
    from public.sections s
    where s.department_id = demo_department_id
    order by s.name
    limit 1
    for update;

    if target_section_id is null then
      raise exception 'Demo coordinator section is unavailable' using errcode = 'P0002';
    end if;
  end if;

  update public.profiles
  set role = case when p_role = 'hod' then 'hod' else 'faculty' end,
      is_coordinator = (p_role = 'coordinator'),
      coordinator_section_id = target_section_id
  where id = p_owner_id
    and department_id = demo_department_id;

  if p_role = 'hod' then
    update public.departments
    set hod_id = p_owner_id
    where id = demo_department_id;
    update public.sections
    set coordinator_id = null
    where department_id = demo_department_id
      and coordinator_id = p_owner_id;
  elsif p_role = 'coordinator' then
    update public.sections
    set coordinator_id = null
    where department_id = demo_department_id
      and coordinator_id = p_owner_id;
    update public.sections
    set coordinator_id = p_owner_id
    where id = target_section_id
      and department_id = demo_department_id;
  else
    update public.sections
    set coordinator_id = null
    where department_id = demo_department_id
      and coordinator_id = p_owner_id;
  end if;
end;
$$;

revoke all on function public.switch_demo_role(uuid, text) from public, anon, authenticated;
grant execute on function public.switch_demo_role(uuid, text) to service_role;
