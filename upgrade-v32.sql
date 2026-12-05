-- Ruta360 upgrade for shelf photos, admin removals and faster loading.
-- Supabase → SQL Editor → New query → paste all of this → Run. Safe to run more than once.

-- 1) Shelf photos bucket (Supabase Storage). Photos are shrunk on the phone to about 70 KB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ruta-photos', 'ruta-photos', true, 1048576, array['image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg','image/webp'];

drop policy if exists "team upload photos" on storage.objects;
create policy "team upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'ruta-photos');
drop policy if exists "team update photos" on storage.objects;
create policy "team update photos" on storage.objects for update to authenticated
  using (bucket_id = 'ruta-photos') with check (bucket_id = 'ruta-photos');
drop policy if exists "admins delete photos" on storage.objects;
create policy "admins delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'ruta-photos' and lower(auth.jwt() ->> 'email') in ('jesse@cejasmicheladas.com','genesis@cejasmicheladas.com','eztv209@gmail.com'));

-- 2) Bosses and dev can remove any visit (drivers can still only remove their own).
drop policy if exists "own delete visits" on public.ruta_visits;
drop policy if exists "own or admin delete visits" on public.ruta_visits;
create policy "own or admin delete visits" on public.ruta_visits for delete to authenticated
  using (rep_id = auth.uid() or lower(auth.jwt() ->> 'email') in ('jesse@cejasmicheladas.com','genesis@cejasmicheladas.com','eztv209@gmail.com'));

-- 3) Faster loading of recent history.
create index if not exists ruta_visits_created_idx on public.ruta_visits (created_at desc);
create index if not exists ruta_meta_updated_idx on public.ruta_store_meta (updated_at desc);
