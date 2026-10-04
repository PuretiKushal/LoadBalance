-- ============================================================================
-- LoadBalance — Storage bucket for generated exports (lesson plan/quiz/
-- assignment PDFs, PPTX decks, circulation timetable PDFs).
--
-- Supabase Storage has its OWN policy system (on storage.objects), separate
-- from the table RLS in 0002_rls.sql — this migration is that equivalent
-- for files rather than rows.
--
-- Path convention: exports are stored at `{user_id}/{filename}`, which is
-- what lets the policies below use `(storage.foldername(name))[1]` to check
-- "is this object under MY folder" cheaply, without a join.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('exports', 'exports', false)
on conflict (id) do nothing;

create policy "exports bucket: users read their own files"
  on storage.objects for select
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "exports bucket: users upload to their own folder"
  on storage.objects for insert
  with check (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "exports bucket: users delete their own files"
  on storage.objects for delete
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);
