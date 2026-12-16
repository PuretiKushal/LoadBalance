-- Track read state for in-app notifications.
alter table public.notifications
  add column if not exists read_at timestamptz;

create index if not exists notifications_unread_in_app_idx
  on public.notifications (user_id, created_at desc)
  where channel = 'in_app' and read_at is null;

-- Users may only change read_at on their own notifications.
drop policy if exists "notifications: mark own read" on public.notifications;
create policy "notifications: mark own read"
  on public.notifications
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
