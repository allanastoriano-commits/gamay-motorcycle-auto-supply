-- Additive, independent hardware quotation module. No existing table edits.
create function public.mas_hw_valid_lines(p jsonb, priced boolean)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare x jsonb; q numeric; s numeric; c numeric;
begin
 if coalesce(jsonb_typeof(p),'') <> 'array' or jsonb_array_length(p)>40 then return false; end if;
 for x in select value from jsonb_array_elements(p) loop
  if jsonb_typeof(x) <> 'object'
    or coalesce(jsonb_typeof(x->'description'),'') <> 'string'
    or length(btrim(x->>'description')) not between 1 and 240
    or coalesce(jsonb_typeof(x->'category'),'') <> 'string' or length(x->>'category') not between 1 and 80
    or coalesce(jsonb_typeof(x->'unit'),'') <> 'string' or length(btrim(x->>'unit')) not between 1 and 25
    or coalesce(jsonb_typeof(x->'quantity'),'') <> 'number' then return false; end if;
  q:=(x->>'quantity')::numeric;
  if q<=0 or q>100000 or q<>round(q,2) then return false; end if;
  if priced then
   if coalesce(jsonb_typeof(x->'cost'),'') <> 'number' or coalesce(jsonb_typeof(x->'price'),'') <> 'number' then return false; end if;
   c:=(x->>'cost')::numeric; s:=(x->>'price')::numeric;
   if c<0 or c>1000000 or c<>round(c,2) or s<0 or s>1000000 or s<>round(s,2) then return false; end if;
  else
   if x ? 'cost' or x ? 'price' then return false; end if;
  end if;
 end loop;
 return true;
exception when others then return false;
end $$;
revoke all on function public.mas_hw_valid_lines(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.mas_hw_valid_lines(jsonb,boolean) to anon,authenticated;

create table public.mas_hw_requests(
 id uuid primary key,
 request_no text generated always as ('HWQ-'||upper(substr(replace(id::text,'-',''),1,16))) stored unique,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 kind text not null check(kind in ('materials','contract')),
 customer_name text not null check(length(btrim(customer_name)) between 1 and 160),
 contact_person text not null check(length(btrim(contact_person)) between 1 and 100),
 contact_detail text not null check(length(btrim(contact_detail)) between 1 and 100),
 site_address text not null check(length(btrim(site_address)) between 1 and 240),
 project text not null check(length(btrim(project)) between 1 and 160),
 scope text not null default '' check(length(scope)<=2000 and (kind='materials' or length(btrim(scope))>0)),
 materials jsonb not null check(octet_length(materials::text)<=20000 and public.mas_hw_valid_lines(materials,false) and (kind='contract' or jsonb_array_length(materials)>0)),
 notes text not null default '' check(length(notes)<=1000),
 photo text check(photo is null or (length(photo)<=500000 and photo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')),
 consent boolean not null check(consent),
 status text not null default 'received' check(status in ('received','quoted','confirmed')),
 quote jsonb,
 quote_total numeric(16,2),
 authorization_reference text check(authorization_reference is null or length(btrim(authorization_reference)) between 1 and 240),
 confirmed_at timestamptz,
 version integer not null default 1 check(version>=1),
 check((status='received' and quote is null and quote_total is null and confirmed_at is null and authorization_reference is null) or
       (status='quoted' and quote is not null and quote_total>0 and confirmed_at is null and authorization_reference is null) or
       (status='confirmed' and quote is not null and quote_total>0 and confirmed_at is not null and authorization_reference is not null))
);
alter table public.mas_hw_requests enable row level security;
revoke all on table public.mas_hw_requests from public,anon,authenticated;
grant insert(id,kind,customer_name,contact_person,contact_detail,site_address,project,scope,materials,notes,photo,consent) on public.mas_hw_requests to anon;
grant select on public.mas_hw_requests to authenticated;
grant update(status,quote,authorization_reference) on public.mas_hw_requests to authenticated;
create policy mas_hw_public_request_insert on public.mas_hw_requests for insert to anon
 with check(status='received' and quote is null and quote_total is null and version=1 and authorization_reference is null and confirmed_at is null);
create policy mas_hw_admin_read on public.mas_hw_requests for select to authenticated using ((select public.mas_is_admin()));
create policy mas_hw_admin_update on public.mas_hw_requests for update to authenticated
 using ((select public.mas_is_admin())) with check ((select public.mas_is_admin()));
create index mas_hw_requests_created_idx on public.mas_hw_requests(created_at desc);
create index mas_hw_requests_status_created_idx on public.mas_hw_requests(status,created_at desc);

create function public.mas_hw_quote_guard()
returns trigger language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
declare k text; n numeric; sale numeric:=0; v date; x jsonb; cost numeric;
begin
 if old.status='confirmed' then raise exception 'Confirmed orders are locked; create a new request for changes'; end if;
 if new.status not in ('quoted','confirmed') or new.quote is null or jsonb_typeof(new.quote)<>'object' or octet_length(new.quote::text)>40000 then
  raise exception 'A complete quotation is required';
 end if;
 foreach k in array array['supplier','supplier_address','signatory','valid_until','terms','work_scope','completion','tin'] loop
  if coalesce(jsonb_typeof(new.quote->k),'') <> 'string' then raise exception 'Quotation field % is invalid',k; end if;
  if length(new.quote->>k)>(case when k in ('terms','work_scope') then 2000 else 240 end) then raise exception 'Quotation field % is too long',k; end if;
 end loop;
 foreach k in array array['supplier','supplier_address','signatory','valid_until','terms'] loop
  if length(btrim(new.quote->>k))=0 then raise exception 'Quotation field % is required',k; end if;
 end loop;
 if (new.quote->>'valid_until') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Valid-until date is invalid'; end if;
 v:=(new.quote->>'valid_until')::date;
 if v < (now() at time zone 'Asia/Manila')::date then raise exception 'Quotation validity date has already passed'; end if;
 if new.kind='contract' and (length(btrim(new.quote->>'work_scope'))=0 or length(btrim(new.quote->>'completion'))=0) then
  raise exception 'Service scope and estimated completion are required';
 end if;
 if not public.mas_hw_valid_lines(new.quote->'lines',true) or (new.kind='materials' and jsonb_array_length(new.quote->'lines')=0) then raise exception 'Quotation material lines are invalid'; end if;
 foreach k in array array['labor_price','labor_cost','delivery_price','delivery_cost','other_cost'] loop
  if coalesce(jsonb_typeof(new.quote->k),'')<>'number' then raise exception 'Quotation amount % is invalid',k; end if;
  n:=(new.quote->>k)::numeric;
  if n<0 or n>10000000 or n<>round(n,2) then raise exception 'Quotation amount % is out of range',k; end if;
 end loop;
 for x in select value from jsonb_array_elements(new.quote->'lines') loop
  sale:=sale+round((x->>'quantity')::numeric*(x->>'price')::numeric,2);
 end loop;
 new.quote_total:=sale+(new.quote->>'labor_price')::numeric+(new.quote->>'delivery_price')::numeric;
 if new.quote_total<=0 then raise exception 'Quotation total must be greater than zero'; end if;
 if new.status='confirmed' then
  if old.status<>'quoted' or new.quote is distinct from old.quote or length(btrim(coalesce(new.authorization_reference,''))) not between 1 and 240 then
   raise exception 'Save quotation first and provide an actual order/contract authorization reference';
  end if;
  new.confirmed_at:=now();
 else
  new.authorization_reference:=null;
  new.confirmed_at:=null;
 end if;
 new.updated_at:=now(); new.version:=old.version+1;
 return new;
end $$;
revoke all on function public.mas_hw_quote_guard() from public,anon,authenticated;
create trigger mas_hw_quote_guard before update on public.mas_hw_requests
 for each row execute function public.mas_hw_quote_guard();

-- POST-only admin reads via invoker RPC, so old installed service workers
-- cannot accidentally cache private GET responses from this new module.
create function public.mas_hw_admin_list(p_offset integer default 0,p_status text default '')
returns table(id uuid,request_no text,created_at timestamptz,kind text,customer_name text,project text,status text,quote_total numeric)
language sql stable security invoker set search_path=pg_catalog,public,pg_temp
as $$
 select r.id,r.request_no,r.created_at,r.kind,r.customer_name,r.project,r.status,r.quote_total
 from public.mas_hw_requests r
 where (select public.mas_is_admin()) and (coalesce(p_status,'')='' or r.status=p_status)
 order by r.created_at desc,r.id desc
 limit 51 offset greatest(0,least(coalesce(p_offset,0),100000))
$$;
revoke all on function public.mas_hw_admin_list(integer,text) from public,anon,authenticated;
grant execute on function public.mas_hw_admin_list(integer,text) to authenticated;

create function public.mas_hw_admin_get(p_id uuid)
returns setof public.mas_hw_requests
language sql stable security invoker set search_path=pg_catalog,public,pg_temp
as $$
 select r.* from public.mas_hw_requests r where r.id=p_id and (select public.mas_is_admin())
$$;
revoke all on function public.mas_hw_admin_get(uuid) from public,anon,authenticated;
grant execute on function public.mas_hw_admin_get(uuid) to authenticated;
