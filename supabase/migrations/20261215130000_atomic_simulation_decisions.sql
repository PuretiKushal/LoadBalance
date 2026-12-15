-- Make timetable decisions a single PostgreSQL transaction.
-- The private profile lookup helpers are used from RLS policies. They must
-- execute as their migration owner so reading profiles does not recursively
-- re-enter the profiles RLS policy. Their fixed search_path values were set
-- when they were moved into the private schema.
ALTER FUNCTION private.current_profile_id() SECURITY DEFINER;
ALTER FUNCTION private.current_user_role() SECURITY DEFINER;
ALTER FUNCTION private.current_department_id() SECURITY DEFINER;
ALTER FUNCTION private.is_hod() SECURITY DEFINER;
ALTER FUNCTION private.coordinates_section(uuid) SECURITY DEFINER;

-- The department row serializes competing decisions in the same department;
-- proposal/simulation rows are also locked and every transition is revalidated
-- inside the transaction rather than relying on earlier application reads.

create or replace function public.decide_simulation(
  p_simulation_id uuid,
  p_decision text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_actor_id uuid := auth.uid();
  v_department_id uuid;
  v_simulation_status public.simulation_status;
  v_base_version_id uuid;
  v_proposed_version_id uuid;
  v_request_id uuid;
  v_proposal_department_id uuid;
  v_proposal_status public.plan_status;
  v_proposal_base_version_id uuid;
  v_current_base_version_id uuid;
  v_rows integer;
begin
  if v_actor_id is null or not private.is_hod() then
    raise exception 'Only an HOD can decide timetable proposals'
      using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Decision must be approve or reject'
      using errcode = '22023';
  end if;

  v_department_id := private.current_department_id();
  if v_department_id is null then
    raise exception 'Your account is not linked to a department'
      using errcode = '42501';
  end if;

  -- Serialize decisions for this department. The lock is held until the
  -- transaction commits or rolls back.
  perform 1
    from public.departments d
    where d.id = v_department_id
    for update;
  if not found then
    raise exception 'Department not found'
      using errcode = '42501';
  end if;

  select
    s.status,
    s.base_version_id,
    s.proposed_version_id,
    s.request_id,
    pv.department_id,
    pv.status,
    pv.based_on_version_id
  into
    v_simulation_status,
    v_base_version_id,
    v_proposed_version_id,
    v_request_id,
    v_proposal_department_id,
    v_proposal_status,
    v_proposal_base_version_id
  from public.simulations s
  join public.plan_versions pv on pv.id = s.proposed_version_id
  where s.id = p_simulation_id
    and pv.department_id = v_department_id
  for update of s, pv;

  if not found or v_proposed_version_id is null then
    raise exception 'Simulation or proposal not found'
      using errcode = 'P0002';
  end if;

  if v_simulation_status not in ('valid', 'exception_required') then
    raise exception 'This simulation is no longer awaiting a decision'
      using errcode = 'P0001';
  end if;

  if v_proposal_status <> 'proposed' then
    raise exception 'This proposal has already been processed'
      using errcode = 'P0001';
  end if;

  if v_proposal_base_version_id is null
     or v_proposal_base_version_id <> v_base_version_id then
    raise exception 'Proposal lineage is inconsistent'
      using errcode = 'P0001';
  end if;

  -- A base must belong to this department and still be its latest official
  -- plan (latest published, or latest draft before first publication).
  select pv.id
    into v_current_base_version_id
    from public.plan_versions pv
    where pv.department_id = v_department_id
      and pv.status = 'published'
    order by pv.version_number desc
    limit 1
    for update;

  if v_current_base_version_id is null then
    select pv.id
      into v_current_base_version_id
      from public.plan_versions pv
      where pv.department_id = v_department_id
        and pv.status = 'draft'
      order by pv.version_number desc
      limit 1
      for update;
  end if;

  if v_current_base_version_id is null
     or v_current_base_version_id <> v_base_version_id then
    raise exception 'This proposal is based on an older timetable; run a new simulation'
      using errcode = 'P0001';
  end if;

  if p_decision = 'approve' then
    update public.plan_versions
      set status = 'published',
          approved_by = v_actor_id,
          effective_from = current_date
      where id = v_proposed_version_id
        and department_id = v_department_id
        and status = 'proposed';
  else
    update public.plan_versions
      set status = 'rejected'
      where id = v_proposed_version_id
        and department_id = v_department_id
        and status = 'proposed';
  end if;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Proposal decision could not be claimed'
      using errcode = 'P0001';
  end if;

  if p_decision = 'reject' then
    update public.simulations
      set status = 'rejected'
      where id = p_simulation_id
        and status in ('valid', 'exception_required');
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'Simulation state changed while rejecting proposal'
        using errcode = 'P0001';
    end if;
  end if;

  if v_request_id is not null then
    update public.requests
      set status = case when p_decision = 'approve' then 'approved'::public.request_status
                        else 'rejected'::public.request_status end,
          updated_at = now()
      where id = v_request_id
        and status = 'simulated';
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'The associated request is no longer awaiting a decision'
        using errcode = 'P0001';
    end if;
  end if;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, before, after
  ) values (
    v_actor_id,
    case when p_decision = 'approve' then 'plan.approved' else 'plan.rejected' end,
    'plan_versions',
    v_proposed_version_id,
    jsonb_build_object('status', 'proposed'),
    jsonb_build_object('status', case when p_decision = 'approve' then 'published' else 'rejected' end,
                       'simulationId', p_simulation_id)
  );

  return v_proposed_version_id;
end;
$$;

revoke all on function public.decide_simulation(uuid, text) from public, anon;
grant execute on function public.decide_simulation(uuid, text) to authenticated;
