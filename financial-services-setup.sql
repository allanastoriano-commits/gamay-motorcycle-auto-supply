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
commit;
