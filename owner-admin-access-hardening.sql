-- Owner-only admin hardening candidate. Do not apply without owner approval and preflight access verification.
-- This script changes grants/policies only; no business records are updated or deleted.
begin;
lock table public.mas_admins in share row exclusive mode;
do $guard$
begin
  if (select count(*) from public.mas_admins) <> 1
     or (select count(*) from public.mas_admins where role='admin') <> 1
  then raise exception 'Owner-only preflight failed: verify the registered owner account before proceeding'; end if;
end;
$guard$;
-- Preserve the existing, sole registered owner. Future expansion requires a deliberate database change.
create unique index mas_admins_single_owner on public.mas_admins ((true));
revoke all on public.mas_admins from public, anon, authenticated;
grant select on public.mas_admins to authenticated;
-- Self-select RLS and server membership checks remain in place.

-- Finance ledger: authenticated is not synonymous with store administrator.
revoke all on public.mas_cash_transactions from public, anon;
grant select, insert, update, delete on public.mas_cash_transactions to authenticated;
alter policy mas_cash_transactions_authenticated_select on public.mas_cash_transactions using (public.mas_is_admin());
alter policy mas_cash_transactions_authenticated_insert on public.mas_cash_transactions with check (public.mas_is_admin());
alter policy mas_cash_transactions_authenticated_update on public.mas_cash_transactions using (public.mas_is_admin()) with check (public.mas_is_admin());
alter policy mas_cash_transactions_authenticated_delete on public.mas_cash_transactions using (public.mas_is_admin());

-- Product cost/inventory source is private. The existing public mas_list_products()
-- SECURITY DEFINER RPC returns active catalog columns WITHOUT acquisition cost.
revoke all on public.mas_products from public, anon;
drop policy mas_products_anon_read_active on public.mas_products;
alter policy mas_products_auth_read on public.mas_products using (public.mas_is_admin());

-- Remove non-application destructive privileges from client roles on store-owned tables.
-- Existing RLS-authorized row CRUD and public customer RPCs are unchanged.
revoke truncate, references, trigger on
  public.mas_admins, public.mas_announcement_settings, public.mas_banner_settings,
  public.mas_cash_transactions, public.mas_eload_sales, public.mas_hw_requests,
  public.mas_internet_service_sales, public.mas_notify_live_control, public.mas_notify_live_inbox,
  public.mas_notify_test_devices, public.mas_notify_test_inbox, public.mas_notify_test_keys,
  public.mas_order_items, public.mas_orders, public.mas_partner_listings,
  public.mas_private_conversations, public.mas_private_live_conversations,
  public.mas_private_live_messages, public.mas_private_messages, public.mas_products,
  public.mas_sales, public.mas_service_requests, public.mas_service_transactions,
  public.mas_services, public.mas_special_orders, public.mas_transport_listings
from public, anon, authenticated;
commit;
