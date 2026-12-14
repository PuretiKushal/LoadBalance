-- Avoid per-row re-evaluation of auth.uid() in RLS policy expressions.
-- Wrapping the stable auth lookup in a scalar SELECT lets PostgreSQL evaluate
-- it once per statement while preserving each policy's existing logic.
do $$
declare
  policy_row record;
  role_list text;
  using_expression text;
  check_expression text;
  command_name text;
  policy_mode text;
  relation_name text;
  statement text;
begin
  for policy_row in
    select
      p.oid,
      p.polname,
      p.polrelid,
      p.polcmd,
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
      and (
        coalesce(pg_get_expr(p.polqual, p.polrelid), '') like '%auth.uid()%'
        or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') like '%auth.uid()%'
      )
  loop
    select string_agg(
      case
        when role_oid = 0 then 'public'
        else quote_ident(pg_get_userbyid(role_oid))
      end,
      ', '
    )
    into role_list
    from unnest(policy_row.polroles) as role_oid;

    using_expression := replace(policy_row.using_expression, 'auth.uid()', '(select auth.uid())');
    check_expression := replace(policy_row.check_expression, 'auth.uid()', '(select auth.uid())');

    command_name := case policy_row.polcmd
      when '*' then 'ALL'
      when 'r' then 'SELECT'
      when 'a' then 'INSERT'
      when 'w' then 'UPDATE'
      when 'd' then 'DELETE'
    end;

    policy_mode := case when policy_row.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end;
    relation_name := format('%I.%I', policy_row.nspname, policy_row.relname);

    execute format('drop policy %I on %s', policy_row.polname, relation_name);

    statement := format(
      'create policy %I on %s as %s for %s to %s',
      policy_row.polname,
      relation_name,
      policy_mode,
      command_name,
      role_list
    );

    if using_expression is not null and command_name <> 'INSERT' then
      statement := statement || format(' using (%s)', using_expression);
    end if;

    if check_expression is not null and command_name <> 'SELECT' then
      statement := statement || format(' with check (%s)', check_expression);
    end if;

    execute statement;
  end loop;
end $$;
