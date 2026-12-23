-- PREPARATION ONLY. Do not execute on the shared production project without approval.
-- Additive only; existing announcement settings, other tables and buckets are untouched.
begin;
alter table public.mas_announcement_settings
  add column video_path text not null default '';
alter table public.mas_announcement_settings
  add constraint mas_announcement_video_path_check check (
    video_path = '' or video_path ~ '^clips/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]mp4$'
  );
grant update (video_path) on public.mas_announcement_settings to authenticated;
-- Existing table-level SELECT grants and announcement RLS policies cover the new column.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('mas-announcement-videos','mas-announcement-videos',false,5000000,array['video/mp4']);
create policy mas_announcement_video_admin_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'mas-announcement-videos'
  and name ~ '^clips/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]mp4$'
  and exists (select 1 from public.mas_admins a where a.user_id = (select auth.uid()))
);
create policy mas_announcement_video_admin_read on storage.objects
for select to authenticated using (
  bucket_id = 'mas-announcement-videos'
  and exists (select 1 from public.mas_admins a where a.user_id = (select auth.uid()))
);
create policy mas_announcement_video_active_read on storage.objects
for select to anon, authenticated using (
  bucket_id = 'mas-announcement-videos'
  and exists (
    select 1 from public.mas_announcement_settings a
    where a.id=1 and a.enabled and a.video_path=storage.objects.name
    and (now() at time zone 'Asia/Manila')::date between a.display_from and a.display_through
  )
);
create policy mas_announcement_video_admin_delete_unused on storage.objects
for delete to authenticated using (
  bucket_id = 'mas-announcement-videos'
  and exists (select 1 from public.mas_admins a where a.user_id = (select auth.uid()))
  and not exists (select 1 from public.mas_announcement_settings a where a.video_path=storage.objects.name)
);
commit;
-- The client uses immutable UUID paths (no upsert) and short-lived signed URLs (10 min).
-- Duration is checked in the browser; bucket enforces MIME and size, not the actual video length.
-- On rollback: restore previous frontend first. Hide/clear the video using the new frontend
-- or approved SQL before removing a storage object. Never delete storage rows directly in SQL.
