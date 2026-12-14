-- TEST ONLY. Do not execute against the production project until reviewed.
begin;
create table if not exists public.mas_notify_test_inbox (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 message text not null check (char_length(message) between 1 and 1000)
);
create table if not exists public.mas_notify_test_devices (
 endpoint text primary key,
 user_id uuid not null,
 subscription jsonb not null,
 updated_at timestamptz not null default now()
);
alter table public.mas_notify_test_inbox enable row level security;
alter table public.mas_notify_test_devices enable row level security;
revoke all on public.mas_notify_test_inbox,public.mas_notify_test_devices from public,anon,authenticated;
grant select,insert,delete on public.mas_notify_test_inbox to service_role;
grant select,insert,update,delete on public.mas_notify_test_devices to service_role;
grant usage,select on sequence public.mas_notify_test_inbox_id_seq to service_role;
-- Atomic global rate limit for the test endpoint; no direct public table access.
create or replace function public.mas_notify_test_accept(p_message text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
 perform pg_catalog.pg_advisory_xact_lock(614260123);
 if (select count(*) from public.mas_notify_test_inbox where created_at > now()-interval '1 minute') >= 12 then
   raise exception 'Too many inquiries. Try again shortly.';
 end if;
 insert into public.mas_notify_test_inbox(message) values (p_message) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.mas_notify_test_accept(text) from public,anon,authenticated;
grant execute on function public.mas_notify_test_accept(text) to service_role;
commit;