#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point to the disposable integration-test database}"

ready_file="/tmp/loadbalance-decision-lock-held"
first_log="/tmp/loadbalance-decision-first.log"
second_log="/tmp/loadbalance-decision-second.log"
rm -f "$ready_file" "$first_log" "$second_log"

# A fresh proposal based on the now-current published version from the main
# integration test. This fixture is created only in the disposable CI database.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.plan_versions (id, department_id, version_number, status, based_on_version_id)
VALUES (
  '20000000-0000-0000-0000-000000000006',
  '10000000-0000-0000-0000-000000000001',
  6,
  'proposed',
  '20000000-0000-0000-0000-000000000002'
);

INSERT INTO public.simulations (id, base_version_id, proposed_version_id, status)
VALUES (
  '40000000-0000-0000-0000-000000000005',
  '20000000-0000-0000-0000-000000000002',
  '20000000-0000-0000-0000-000000000006',
  'valid'
);
SQL

# Session one approves and deliberately holds its transaction open after the
# RPC returns. The marker proves the first decision has acquired its locks
# before session two attempts the conflicting rejection.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 >"$first_log" 2>&1 <<'SQL' &
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT public.decide_simulation(
  '40000000-0000-0000-0000-000000000005', 'approve'
);
\! touch /tmp/loadbalance-decision-lock-held
SELECT pg_sleep(2);
COMMIT;
SQL
first_pid=$!

for _ in $(seq 1 100); do
  if [[ -f "$ready_file" ]]; then break; fi
  if ! kill -0 "$first_pid" 2>/dev/null; then
    cat "$first_log"
    echo "First concurrent decision exited before acquiring its lock" >&2
    exit 1
  fi
  sleep 0.05
done

if [[ ! -f "$ready_file" ]]; then
  cat "$first_log"
  echo "Timed out waiting for the first decision to acquire its locks" >&2
  exit 1
fi

# Session two must wait for session one, then fail because the proposal is
# already published. A successful rejection would indicate a double decision.
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 >"$second_log" 2>&1 <<'SQL'
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT public.decide_simulation(
  '40000000-0000-0000-0000-000000000005', 'reject'
);
SQL
then
  wait "$first_pid"
  cat "$first_log" "$second_log"
  echo "Second concurrent decision unexpectedly succeeded" >&2
  exit 1
fi

wait "$first_pid"
if ! grep -q "already been processed" "$second_log"; then
  cat "$first_log" "$second_log"
  echo "Second decision failed for an unexpected reason" >&2
  exit 1
fi

# Exactly one decision and one audit record must be committed.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF (SELECT status FROM public.plan_versions
      WHERE id = '20000000-0000-0000-0000-000000000006') <> 'published' THEN
    RAISE EXCEPTION 'concurrent decision did not leave the winning approval published';
  END IF;
  IF (SELECT count(*) FROM public.audit_logs
      WHERE entity_id = '20000000-0000-0000-0000-000000000006'
        AND action = 'plan.approved') <> 1 THEN
    RAISE EXCEPTION 'concurrent decisions did not produce exactly one approval audit row';
  END IF;
  IF EXISTS (SELECT 1 FROM public.audit_logs
             WHERE entity_id = '20000000-0000-0000-0000-000000000006'
               AND action = 'plan.rejected') THEN
    RAISE EXCEPTION 'losing rejection wrote an audit row';
  END IF;
END
$$;
SQL

echo "Concurrent approval/rejection test passed: one winner, one rejected decision, one audit row."
