-- Periodically reclaim demo auth accounts and their isolated tenant data.
create or replace function public.cleanup_expired_demo_workspaces()
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  demo_owner record;
  cleaned_count integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  for demo_owner in
    select p.id, p.department_id
    from public.profiles p
    join public.departments d on d.id = p.department_id
    join auth.users u on u.id = p.id
    where d.is_demo = true
      and coalesce(u.raw_app_meta_data->>'demo_mode', 'false') = 'true'
      and u.created_at < now() - interval '30 days'
  loop
    perform public.reset_demo_department(demo_owner.department_id, demo_owner.id);
    delete from auth.users where id = demo_owner.id;
    cleaned_count := cleaned_count + 1;
  end loop;

  -- Also remove expired demo auth users that no longer own a workspace.
  delete from auth.users
    where coalesce(raw_app_meta_data->>'demo_mode', 'false') = 'true'
      and created_at < now() - interval '30 days';

  return cleaned_count;
end;
$$;

revoke all on function public.cleanup_expired_demo_workspaces() from public, anon, authenticated;
grant execute on function public.cleanup_expired_demo_workspaces() to service_role;
