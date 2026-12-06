-- Ruta360 v57: make sure shelf photos upload and the bosses can see them.
-- Safe to run more than once. Supabase > SQL Editor > New query > paste > Run.

-- Photo bucket exists and is viewable by the app
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ruta-photos', 'ruta-photos', true, 1048576, array['image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg','image/webp'];

-- Signed-in team members can upload, re-send and read photos
drop policy if exists "team upload photos" on storage.objects;
create policy "team upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'ruta-photos');
drop policy if exists "team update photos" on storage.objects;
create policy "team update photos" on storage.objects for update to authenticated
  using (bucket_id = 'ruta-photos') with check (bucket_id = 'ruta-photos');
drop policy if exists "team read photos" on storage.objects;
create policy "team read photos" on storage.objects for select to authenticated
  using (bucket_id = 'ruta-photos');
