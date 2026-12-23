
create table public.mas_private_live_conversations (
 id uuid primary key default gen_random_uuid(),
 token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
 customer_name text not null check (char_length(btrim(customer_name)) between 2 and 80),
 created_at timestamptz not null default now(),
 last_activity timestamptz not null default now(),
 last_message text not null default '',
 last_direction text not null default 'customer' check (last_direction in ('customer','admin')),
 last_message_id bigint not null default 0,
 last_customer_message_id bigint not null default 0,
 admin_read_through bigint not null default 0
);
create table public.mas_private_live_messages (
 id bigint generated always as identity primary key,
 conversation_id uuid not null references public.mas_private_live_conversations(id) on delete cascade,
 request_id uuid not null,
 direction text not null check (direction in ('customer','admin')),
 message text not null check (char_length(btrim(message)) between 1 and 1000),
 created_at timestamptz not null default now(),
 unique (conversation_id,request_id)
);
create index mas_private_live_thread_history on public.mas_private_live_messages(conversation_id,id desc);
create index mas_private_live_customer_rate on public.mas_private_live_messages(created_at) where direction='customer';
create index mas_private_live_threads_recent on public.mas_private_live_conversations(last_message_id desc);
alter table public.mas_private_live_conversations enable row level security;
alter table public.mas_private_live_messages enable row level security;
revoke all on public.mas_private_live_conversations,public.mas_private_live_messages from public,anon,authenticated;
grant select,insert,update,delete on public.mas_private_live_conversations,public.mas_private_live_messages to service_role;
grant usage,select on sequence public.mas_private_live_messages_id_seq to service_role;

create function public.mas_private_live_customer_send(p_hash text,p_name text,p_message text,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.mas_private_live_conversations%rowtype; m public.mas_private_live_messages%rowtype;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_name is null or char_length(btrim(p_name)) not between 2 and 80 or p_message is null or char_length(btrim(p_message)) not between 1 and 1000 or p_request is null then return jsonb_build_object('status','invalid'); end if;
 perform pg_advisory_xact_lock(176024,3101);
 select * into c from public.mas_private_live_conversations where token_hash=p_hash for update;
 if found then
   select * into m from public.mas_private_live_messages where conversation_id=c.id and request_id=p_request;
   if found then return jsonb_build_object('status',case when m.direction='customer' then 'duplicate' else 'invalid' end,'id',m.id); end if;
   if (select count(*) from public.mas_private_live_messages where conversation_id=c.id and direction='customer' and created_at>now()-interval '1 hour')>=20 then return jsonb_build_object('status','limited'); end if;
 end if;
 if (select count(*) from public.mas_private_live_messages where direction='customer' and created_at>now()-interval '1 hour')>=500 then return jsonb_build_object('status','limited'); end if;
 if c.id is null then insert into public.mas_private_live_conversations(token_hash,customer_name) values(p_hash,btrim(p_name)) returning * into c; end if;
 insert into public.mas_private_live_messages(conversation_id,request_id,direction,message) values(c.id,p_request,'customer',btrim(p_message)) returning * into m;
 update public.mas_private_live_conversations set customer_name=btrim(p_name),last_activity=m.created_at,last_message=m.message,last_direction=m.direction,last_message_id=m.id,last_customer_message_id=m.id where id=c.id;
 return jsonb_build_object('status','accepted','id',m.id);
end $$;

create function public.mas_private_live_admin_reply(p_conversation uuid,p_message text,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.mas_private_live_conversations%rowtype; m public.mas_private_live_messages%rowtype;
begin
 if p_message is null or char_length(btrim(p_message)) not between 1 and 1000 or p_request is null or p_conversation is null then return jsonb_build_object('status','invalid'); end if;
 select * into c from public.mas_private_live_conversations where id=p_conversation for update;
 if not found then return jsonb_build_object('status','not_found'); end if;
 select * into m from public.mas_private_live_messages where conversation_id=c.id and request_id=p_request;
 if found then return jsonb_build_object('status',case when m.direction='admin' then 'duplicate' else 'invalid' end,'id',m.id); end if;
 insert into public.mas_private_live_messages(conversation_id,request_id,direction,message) values(c.id,p_request,'admin',btrim(p_message)) returning * into m;
 update public.mas_private_live_conversations set last_activity=m.created_at,last_message=m.message,last_direction=m.direction,last_message_id=m.id,admin_read_through=greatest(admin_read_through,last_customer_message_id) where id=c.id;
 return jsonb_build_object('status','accepted','id',m.id);
end $$;

create function public.mas_private_live_admin_read(p_conversation uuid,p_through bigint)
returns boolean language sql security invoker set search_path='' as $$
 with updated as (update public.mas_private_live_conversations set admin_read_through=greatest(admin_read_through,least(p_through,last_customer_message_id)) where id=p_conversation and p_through>=0 returning id) select exists(select 1 from updated)
$$;
revoke all on function public.mas_private_live_customer_send(text,text,text,uuid),public.mas_private_live_admin_reply(uuid,text,uuid),public.mas_private_live_admin_read(uuid,bigint) from public,anon,authenticated;
grant execute on function public.mas_private_live_customer_send(text,text,text,uuid),public.mas_private_live_admin_reply(uuid,text,uuid),public.mas_private_live_admin_read(uuid,bigint) to service_role;
