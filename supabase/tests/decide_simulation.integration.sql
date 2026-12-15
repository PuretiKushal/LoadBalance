-- Exercises the actual public.decide_simulation() PL/pgSQL function.
\set ON_ERROR_STOP on
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);

DO $$
DECLARE
  v_result uuid;
  v_failed boolean;
  v_state text;
BEGIN
  -- Approval atomically publishes the proposal, approves its request, and audits it.
  v_result := public.decide_simulation(
    '40000000-0000-0000-0000-000000000001', 'approve'
  );
  IF v_result <> '20000000-0000-0000-0000-000000000002'::uuid THEN
    RAISE EXCEPTION 'approval returned the wrong proposal id';
  END IF;
  IF (SELECT status FROM public.plan_versions WHERE id = v_result) <> 'published' THEN
    RAISE EXCEPTION 'approval did not publish the proposal';
  END IF;
  IF (SELECT approved_by FROM public.plan_versions WHERE id = v_result)
      <> '10000000-0000-0000-0000-000000000002'::uuid THEN
    RAISE EXCEPTION 'approval did not record the HOD';
  END IF;
  IF (SELECT status FROM public.requests
      WHERE id = '30000000-0000-0000-0000-000000000001') <> 'approved' THEN
    RAISE EXCEPTION 'approval did not transition its request';
  END IF;
  IF (SELECT count(*) FROM public.audit_logs
      WHERE entity_id = v_result AND action = 'plan.approved') <> 1 THEN
    RAISE EXCEPTION 'approval audit row missing';
  END IF;

  -- Rejection transitions both simulation and proposal and writes an audit row.
  PERFORM public.decide_simulation(
    '40000000-0000-0000-0000-000000000002', 'reject'
  );
  IF (SELECT status FROM public.plan_versions
      WHERE id = '20000000-0000-0000-0000-000000000003') <> 'rejected' THEN
    RAISE EXCEPTION 'rejection did not reject the proposal';
  END IF;
  IF (SELECT status FROM public.simulations
      WHERE id = '40000000-0000-0000-0000-000000000002') <> 'rejected' THEN
    RAISE EXCEPTION 'rejection did not reject the simulation';
  END IF;
  IF (SELECT count(*) FROM public.audit_logs
      WHERE entity_id = '20000000-0000-0000-0000-000000000003'
        AND action = 'plan.rejected') <> 1 THEN
    RAISE EXCEPTION 'rejection audit row missing';
  END IF;

  -- Stale lineage is rejected without changing the proposal.
  v_failed := false;
  BEGIN
    PERFORM public.decide_simulation(
      '40000000-0000-0000-0000-000000000003', 'approve'
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'stale proposal was unexpectedly accepted'; END IF;
  IF (SELECT status FROM public.plan_versions
      WHERE id = '20000000-0000-0000-0000-000000000004') <> 'proposed' THEN
    RAISE EXCEPTION 'stale proposal was mutated';
  END IF;

  -- A request transition failure must roll back the earlier proposal update.
  v_failed := false;
  BEGIN
    PERFORM public.decide_simulation(
      '40000000-0000-0000-0000-000000000004', 'approve'
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'invalid request state was unexpectedly accepted'; END IF;
  IF (SELECT status FROM public.plan_versions
      WHERE id = '20000000-0000-0000-0000-000000000005') <> 'proposed' THEN
    RAISE EXCEPTION 'failed request transition did not roll back proposal status';
  END IF;
  IF (SELECT count(*) FROM public.audit_logs
      WHERE entity_id = '20000000-0000-0000-0000-000000000005') <> 0 THEN
    RAISE EXCEPTION 'failed decision left an audit row behind';
  END IF;
  IF (SELECT status FROM public.requests
      WHERE id = '30000000-0000-0000-0000-000000000002') <> 'pending' THEN
    RAISE EXCEPTION 'failed decision changed the request';
  END IF;

  -- Invalid decision values are rejected explicitly.
  v_failed := false;
  BEGIN
    PERFORM public.decide_simulation(
      '40000000-0000-0000-0000-000000000003', 'publish'
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'invalid decision value was accepted'; END IF;
END
$$;

-- Authorization is checked against the caller's actual profile role.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    PERFORM public.decide_simulation(
      '40000000-0000-0000-0000-000000000003', 'reject'
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'non-HOD was allowed to decide a proposal'; END IF;
END
$$;
