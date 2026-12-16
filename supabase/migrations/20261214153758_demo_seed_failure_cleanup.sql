-- Roll back an incomplete demo seed without ever touching a permanent tenant.
-- The seeder creates the demo department first, then its owner profile, before
-- inserting any dependent tenant data. Therefore an owner-less demo department
-- at this point is an empty setup artifact and can be safely removed.
create or replace function public.cleanup_demo_workspace_seed(
  p_department_id uuid,
  p_owner_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_department_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.departments d
    where d.id = p_department_id and d.is_demo = true
  ) then
    raise exception 'Demo workspace not found' using errcode = '42501';
  end if;

  select p.department_id into owner_department_id
  from public.profiles p
  where p.id = p_owner_id;

  if owner_department_id = p_department_id then
    perform public.reset_demo_department(p_department_id, p_owner_id);
    return;
  end if;

  -- Before the owner profile is created, no other seed operation has run.
  -- Refuse cleanup if any profile is attached, rather than guessing ownership.
  if exists (
    select 1 from public.profiles p
    where p.department_id = p_department_id
  ) then
    raise exception 'Refusing to clean a demo workspace with an unexpected owner state'
      using errcode = '42501';
  end if;

  delete from public.departments d
  where d.id = p_department_id and d.is_demo = true;
end;
$$;

revoke all on function public.cleanup_demo_workspace_seed(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cleanup_demo_workspace_seed(uuid, uuid) to service_role;
