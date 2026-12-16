-- Serialize demo launch claims so concurrent requests cannot exceed the global cap.
create or replace function public.claim_demo_launch(p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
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

  -- A global transaction lock makes the global count-and-insert atomic.
  -- The second lock preserves per-IP serialization if this function evolves.
  perform pg_catalog.pg_advisory_xact_lock(2147483647, 2147483647);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_ip_hash));

  delete from public.demo_launches
  where created_at < pg_catalog.now() - interval '24 hours';

  select count(*) into recent_ip_count
  from public.demo_launches
  where ip_hash = p_ip_hash
    and created_at > pg_catalog.now() - interval '1 hour';

  select count(*) into recent_global_count
  from public.demo_launches
  where created_at > pg_catalog.now() - interval '1 hour';

  if recent_ip_count >= 5 or recent_global_count >= 40 then
    raise exception 'Demo launch limit reached. Please try again later.'
      using errcode = 'P0001';
  end if;

  insert into public.demo_launches (ip_hash) values (p_ip_hash);
end;
$$;

revoke all on function public.claim_demo_launch(text) from public, anon, authenticated;
grant execute on function public.claim_demo_launch(text) to service_role;
