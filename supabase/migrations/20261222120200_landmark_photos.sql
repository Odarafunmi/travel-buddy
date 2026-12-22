-- Landmark photos: anyone can view them, only the administrator can add or remove them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('landmarks', 'landmarks', true, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy "admin manages landmark photos" on storage.objects for all to authenticated
  using (bucket_id = 'landmarks' and (select public.is_admin()))
  with check (bucket_id = 'landmarks' and (select public.is_admin()));
