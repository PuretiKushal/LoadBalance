-- Keep the launch rate-limit ledger inaccessible to browser-facing roles.
revoke all on table public.demo_launches from public, anon, authenticated;
grant all on table public.demo_launches to service_role;
