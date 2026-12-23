-- Disposable local copy of ONLY the existing announcement schema and admin policy structure.
-- Never apply this baseline to any hosted or existing database.
create table public.mas_admins(user_id uuid primary key);
alter table public.mas_admins enable row level security;
revoke all on public.mas_admins from anon, authenticated;
grant select on public.mas_admins to authenticated;
create policy mas_admins_self on public.mas_admins for select to authenticated
using (user_id = (select auth.uid()));
create table public.mas_announcement_settings(
 id integer primary key default 1 check(id=1),
 enabled boolean not null default false,
 title text not null check(char_length(btrim(title)) between 1 and 100),
 message text not null check(char_length(btrim(message)) between 1 and 600),
 display_from date not null,
 display_through date not null check(display_through>=display_from),
 image_data text not null default '' check(char_length(image_data)<=410000 and (image_data='' or image_data ~ '^data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$'))
);
alter table public.mas_announcement_settings enable row level security;
revoke all on public.mas_announcement_settings from anon, authenticated;
grant select on public.mas_announcement_settings to anon,authenticated;
grant update(enabled,title,message,display_from,display_through,image_data) on public.mas_announcement_settings to authenticated;
create policy announcement_admin_read on public.mas_announcement_settings for select to authenticated
 using(exists(select 1 from public.mas_admins a where a.user_id=(select auth.uid())));
create policy announcement_admin_update on public.mas_announcement_settings for update to authenticated
 using(exists(select 1 from public.mas_admins a where a.user_id=(select auth.uid())))
 with check(exists(select 1 from public.mas_admins a where a.user_id=(select auth.uid())));
create policy announcement_public_active on public.mas_announcement_settings for select to anon,authenticated
 using(enabled and (now() at time zone 'Asia/Manila')::date between display_from and display_through);
insert into public.mas_announcement_settings(enabled,title,message,display_from,display_through,image_data)
values(true,'Synthetic test title','Synthetic test message',(now() at time zone 'Asia/Manila')::date,(now() at time zone 'Asia/Manila')::date,'');
