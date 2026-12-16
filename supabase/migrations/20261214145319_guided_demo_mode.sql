-- Guided demo mode: every visitor gets an isolated, disposable department.
-- Real departments and their rows are never reused or modified.

alter table public.departments
  add column if not exists is_demo boolean not null default false;

create or replace function public.prevent_demo_flag_changes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.is_demo is distinct from old.is_demo
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Demo department status can only be changed by trusted server operations'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_demo_department_flag on public.departments;
create trigger protect_demo_department_flag
  before update on public.departments
  for each row execute function public.prevent_demo_flag_changes();

-- Private rate-limit ledger. No client-facing policies or grants.
create table if not exists public.demo_launches (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.demo_launches enable row level security;
create index if not exists demo_launches_created_at_idx
  on public.demo_launches (created_at desc);
create index if not exists demo_launches_ip_created_idx
  on public.demo_launches (ip_hash, created_at desc);

create or replace function public.claim_demo_launch(p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recent_ip_count integer;
  recent_global_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_ip_hash is null or length(p_ip_hash) < 32 then
    raise exception 'Invalid demo launch fingerprint' using errcode = '22023';
  end if;

  delete from public.demo_launches
    where created_at < now() - interval '24 hours';

  perform pg_advisory_xact_lock(hashtext(p_ip_hash));

  select count(*) into recent_ip_count
    from public.demo_launches
    where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  select count(*) into recent_global_count
    from public.demo_launches
    where created_at > now() - interval '1 hour';

  if recent_ip_count >= 5 or recent_global_count >= 40 then
    raise exception 'Demo launch limit reached. Please try again later.'
      using errcode = 'P0001';
  end if;

  insert into public.demo_launches (ip_hash) values (p_ip_hash);
end;
$$;

revoke all on function public.claim_demo_launch(text) from public, anon, authenticated;
grant execute on function public.claim_demo_launch(text) to service_role;

-- Reset only the calling demo user's own tenant. The caller must pass their
-- authenticated user ID and the department currently attached to their
-- profile. Synthetic faculty auth users are removed along with their profiles.
create or replace function public.reset_demo_department(
  p_department_id uuid,
  p_owner_id uuid
)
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

  delete from auth.users
    where id in (
      select p.id from public.profiles p
      where p.department_id = p_department_id and p.id <> p_owner_id
    );

  delete from public.departments where id = p_department_id;
end;
$$;

revoke all on function public.reset_demo_department(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reset_demo_department(uuid, uuid) to service_role;
