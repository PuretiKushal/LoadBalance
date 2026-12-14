-- Replace broad ALL policies with write-only commands when a separate
-- department-read policy exists. This preserves the same predicates while
-- preventing the write policy from overlapping the read policy on SELECT.
do $$
declare
  policy_row record;
  role_list text;
  using_expression text;
  check_expression text;
  relation_name text;
  new_policy_name text;
  statement text;
begin
  for policy_row in
    select
      p.polname,
      p.polrelid,
      p.polpermissive,
      p.polroles,
      n.nspname,
      c.relname,
      pg_get_expr(p.polqual, p.polrelid) as using_expression,
      pg_get_expr(p.polwithcheck, p.polrelid) as check_expression
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and p.polcmd = '*'
      and exists (
        select 1 from pg_policy read_policy
        where read_policy.polrelid = p.polrelid
          and read_policy.polcmd = 'r'
          and read_policy.oid <> p.oid
      )
  loop
    select string_agg(
      case when role_oid = 0 then 'public' else quote_ident(pg_get_userbyid(role_oid)) end,
      ', '
    )
    into role_list
    from unnest(policy_row.polroles) as role_oid;

    relation_name := format('%I.%I', policy_row.nspname, policy_row.relname);
    using_expression := policy_row.using_expression;
    check_expression := policy_row.check_expression;

    execute format('drop policy %I on %s', policy_row.polname, relation_name);

    new_policy_name := policy_row.polname || '_insert';
    statement := format(
      'create policy %I on %s as %s for INSERT to %s with check (%s)',
      new_policy_name, relation_name,
      case when policy_row.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end,
      role_list, check_expression
    );
    execute statement;

    new_policy_name := policy_row.polname || '_update';
    statement := format(
      'create policy %I on %s as %s for UPDATE to %s using (%s) with check (%s)',
      new_policy_name, relation_name,
      case when policy_row.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end,
      role_list, using_expression, check_expression
    );
    execute statement;

    new_policy_name := policy_row.polname || '_delete';
    statement := format(
      'create policy %I on %s as %s for DELETE to %s using (%s)',
      new_policy_name, relation_name,
      case when policy_row.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end,
      role_list, using_expression
    );
    execute statement;
  end loop;
end $$;

-- The two request-update policies are intentionally OR-combined. The
-- WITH CHECK repeats the combined predicate so an update cannot move a row
-- outside the caller's permitted scope.
do $$
declare
  hod_predicate text;
  requester_predicate text;
  combined_predicate text;
begin
  select qual into hod_predicate
  from pg_policies
  where schemaname = 'public'
    and tablename = 'requests'
    and policyname = 'requests: HOD can update within department';

  select qual into requester_predicate
  from pg_policies
  where schemaname = 'public'
    and tablename = 'requests'
    and policyname = 'requests: requester can update own while pending';

  if hod_predicate is null or requester_predicate is null then
    raise exception 'Expected requests update policies were not found';
  end if;

  combined_predicate := format('(%s) OR (%s)', hod_predicate, requester_predicate);

  drop policy "requests: HOD can update within department" on public.requests;
  drop policy "requests: requester can update own while pending" on public.requests;

  execute format(
    'create policy "requests: HOD or requester can update" on public.requests as permissive for UPDATE to public using (%s) with check (%s)',
    combined_predicate,
    combined_predicate
  );
end $$;
