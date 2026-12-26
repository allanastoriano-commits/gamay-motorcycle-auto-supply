-- Candidate setup only. Review and authorize separately before running on the shared live project.
begin;
create table public.mas_cash_withdrawal_settings (
  id integer primary key check (id = 1),
  availability text not null default 'confirm' check (availability in ('confirm','available','paused')),
  accepted_cards text not null default '' check (char_length(accepted_cards) <= 180),
  service_fees text not null default '' check (char_length(service_fees) <= 180),
  service_hours text not null default '' check (char_length(service_hours) <= 160),
  service_location text not null default '' check (char_length(service_location) <= 160),
  updated_at timestamptz not null default now()
);
alter table public.mas_cash_withdrawal_settings enable row level security;
revoke all on public.mas_cash_withdrawal_settings from public, anon, authenticated;
grant select on public.mas_cash_withdrawal_settings to anon, authenticated;
grant update (availability, accepted_cards, service_fees, service_hours, service_location) on public.mas_cash_withdrawal_settings to authenticated;
create policy cash_public_read on public.mas_cash_withdrawal_settings for select to anon, authenticated using (id=1);
create policy cash_admin_update on public.mas_cash_withdrawal_settings for update to authenticated
using (id=1 and exists (select 1 from public.mas_admins a where a.user_id=(select auth.uid())))
with check (id=1 and exists (select 1 from public.mas_admins a where a.user_id=(select auth.uid())));
create function public.mas_cash_settings_touch() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.mas_cash_settings_touch() from public, anon, authenticated;
create trigger mas_cash_settings_touch before update on public.mas_cash_withdrawal_settings
for each row execute function public.mas_cash_settings_touch();
insert into public.mas_cash_withdrawal_settings (id) values (1);
-- GCash separate public business settings. Initial state is hidden.
create table public.mas_gcash_service_settings (
  id integer primary key check (id=1),
  enabled boolean not null default false,
  cash_in boolean not null default false,
  cash_out boolean not null default false,
  service_fees text not null default '' check (char_length(service_fees)<=240),
  service_hours text not null default '' check (char_length(service_hours)<=160),
  service_location text not null default '' check (char_length(service_location)<=160),
  account_name_1 text not null default '' check (char_length(account_name_1)<=100),
  account_number_1 text not null default '' check (account_number_1='' or account_number_1 ~ '^09[0-9]{9}$'),
  account_qr_1 text not null default '' check (char_length(account_qr_1)<=341400 and (account_qr_1='' or account_qr_1 ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$')),
  account_name_2 text not null default '' check (char_length(account_name_2)<=100),
  account_number_2 text not null default '' check (account_number_2='' or account_number_2 ~ '^09[0-9]{9}$'),
  account_qr_2 text not null default '' check (char_length(account_qr_2)<=341400 and (account_qr_2='' or account_qr_2 ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$')),
  account_name_3 text not null default '' check (char_length(account_name_3)<=100),
  account_number_3 text not null default '' check (account_number_3='' or account_number_3 ~ '^09[0-9]{9}$'),
  account_qr_3 text not null default '' check (char_length(account_qr_3)<=341400 and (account_qr_3='' or account_qr_3 ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$')),
  updated_at timestamptz not null default now(),
  check ((account_name_1='' and account_number_1='' and account_qr_1='') or (btrim(account_name_1)<>'' and (account_number_1<>'' or account_qr_1<>''))),
  check ((account_name_2='' and account_number_2='' and account_qr_2='') or (btrim(account_name_2)<>'' and (account_number_2<>'' or account_qr_2<>''))),
  check ((account_name_3='' and account_number_3='' and account_qr_3='') or (btrim(account_name_3)<>'' and (account_number_3<>'' or account_qr_3<>''))),
  check (account_number_1='' or account_number_2='' or account_number_1<>account_number_2),
  check (account_number_1='' or account_number_3='' or account_number_1<>account_number_3),
  check (account_number_2='' or account_number_3='' or account_number_2<>account_number_3),
  check (not enabled or cash_in or cash_out or account_name_1<>'' or account_name_2<>'' or account_name_3<>'')
);
alter table public.mas_gcash_service_settings enable row level security;
revoke all on public.mas_gcash_service_settings from public, anon, authenticated;
grant select on public.mas_gcash_service_settings to anon, authenticated;
grant update (enabled,cash_in,cash_out,service_fees,service_hours,service_location,account_name_1,account_number_1,account_qr_1,account_name_2,account_number_2,account_qr_2,account_name_3,account_number_3,account_qr_3) on public.mas_gcash_service_settings to authenticated;
create policy gcash_public_enabled on public.mas_gcash_service_settings for select to anon, authenticated using (id=1 and enabled);
create policy gcash_admin_read on public.mas_gcash_service_settings for select to authenticated
using (id=1 and exists (select 1 from public.mas_admins a where a.user_id=(select auth.uid())));
create policy gcash_admin_update on public.mas_gcash_service_settings for update to authenticated
using (id=1 and exists (select 1 from public.mas_admins a where a.user_id=(select auth.uid())))
with check (id=1 and exists (select 1 from public.mas_admins a where a.user_id=(select auth.uid())));
create trigger mas_gcash_settings_touch before update on public.mas_gcash_service_settings
for each row execute function public.mas_cash_settings_touch();
insert into public.mas_gcash_service_settings (id) values (1);
commit;
