-- Workload limits are shared reference data, not tenant-owned rows.
-- Demo HODs may read them but must never mutate values used by real departments.
create policy "workload_limits: demo users cannot insert"
  on public.workload_limits as restrictive
  for insert to authenticated
  with check (
    not exists (
      select 1 from public.profiles p
      join public.departments d on d.id = p.department_id
      where p.id = (select auth.uid()) and d.is_demo = true
    )
  );

create policy "workload_limits: demo users cannot update"
  on public.workload_limits as restrictive
  for update to authenticated
  using (
    not exists (
      select 1 from public.profiles p
      join public.departments d on d.id = p.department_id
      where p.id = (select auth.uid()) and d.is_demo = true
    )
  )
  with check (
    not exists (
      select 1 from public.profiles p
      join public.departments d on d.id = p.department_id
      where p.id = (select auth.uid()) and d.is_demo = true
    )
  );

create policy "workload_limits: demo users cannot delete"
  on public.workload_limits as restrictive
  for delete to authenticated
  using (
    not exists (
      select 1 from public.profiles p
      join public.departments d on d.id = p.department_id
      where p.id = (select auth.uid()) and d.is_demo = true
    )
  );
