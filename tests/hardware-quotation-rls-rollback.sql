-- Run only in an authorized project SQL console; all test rows are rolled back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.mas_admins limit 1),true);
select set_config('mas.hw_test_admin',(select user_id::text from public.mas_admins limit 1),true);
set local role anon;
insert into public.mas_hw_requests(id,kind,customer_name,contact_person,contact_detail,site_address,project,scope,materials,notes,consent)
values ('deca0000-0000-4000-8000-000000000001','materials','TEST ONLY school','Test contact','TEST','TEST address','TEST project','',
 '[{"description":"Test cement","category":"Building Materials","quantity":2.5,"unit":"Bag"}]','',true);
insert into public.mas_hw_requests(id,kind,customer_name,contact_person,contact_detail,site_address,project,scope,materials,notes,consent)
values ('deca0002-0000-4000-8000-000000000002','contract','TEST ONLY school','Test contact','TEST','TEST address','TEST repair','Test classroom painting','[]','',true);
do $test$ declare denied boolean:=false; begin
 begin perform 1 from public.mas_hw_requests; exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Anonymous read was possible'; end if;
 denied:=false;
 begin update public.mas_hw_requests set status='confirmed'; exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Anonymous update was possible'; end if;
 denied:=false;
 begin insert into public.mas_hw_requests(id,kind,customer_name,contact_person,contact_detail,site_address,project,materials,consent)
 values('deca0003-0000-4000-8000-000000000003','materials','Test','Test','Test','Test','Test','[{"description":"Invalid","category":"Other","quantity":-1,"unit":"Pc"}]',true);
 exception when check_violation then denied:=true;end;
 if not denied then raise exception 'Invalid materials were accepted'; end if;
end $test$;
reset role;
select set_config('request.jwt.claim.sub','deca0000-0000-4000-8000-000000000009',true);
set local role authenticated;
do $test$ declare ct integer; begin
 select count(*) into ct from public.mas_hw_admin_get('deca0000-0000-4000-8000-000000000001');
 if ct<>0 then raise exception 'Non-admin could read private record'; end if;
 select count(*) into ct from public.mas_hw_requests where id='deca0000-0000-4000-8000-000000000001';
 if ct<>0 then raise exception 'Non-admin direct read possible'; end if;
 update public.mas_hw_requests set status='confirmed' where id='deca0000-0000-4000-8000-000000000001';
 get diagnostics ct=row_count;if ct<>0 then raise exception 'Non-admin update possible'; end if;
end $test$;
reset role;
select set_config('request.jwt.claim.sub',current_setting('mas.hw_test_admin'),true);
set local role authenticated;
do $test$ declare q jsonb; ct integer; total numeric; denied boolean:=false; v integer; begin
 if not public.mas_is_admin() then raise exception 'Admin role simulation failed'; end if;
 select count(*) into ct from public.mas_hw_admin_get('deca0000-0000-4000-8000-000000000001');
 if ct<>1 then raise exception 'Admin cannot read submitted request'; end if;
 q:=jsonb_build_object('supplier','TEST Supplier','supplier_address','TEST Address','signatory','TEST Signatory','tin','','valid_until',(current_date+30)::text,'terms','Test only','work_scope','','completion','Delivery within a week','lines','[{"description":"Test cement","category":"Building Materials","quantity":2.5,"unit":"Bag","cost":250,"price":350}]'::jsonb,'labor_price',120,'labor_cost',80,'delivery_price',50,'delivery_cost',30,'other_cost',10);
 update public.mas_hw_requests set status='quoted',quote=q where id='deca0000-0000-4000-8000-000000000001' and version=1 returning quote_total,version into total,v;
 if total<>1045 or v<>2 then raise exception 'Quotation total/version wrong: %, %',total,v; end if;
 update public.mas_hw_requests set status='quoted',quote=q where id='deca0000-0000-4000-8000-000000000001' and version=1;
 get diagnostics ct=row_count;if ct<>0 then raise exception 'Stale update allowed'; end if;
 begin update public.mas_hw_requests set status='confirmed',authorization_reference=null where id='deca0000-0000-4000-8000-000000000001'; exception when raise_exception then denied:=true;end;
 if not denied then raise exception 'Confirmation without reference succeeded'; end if;
 update public.mas_hw_requests set status='confirmed',authorization_reference='TEST PO' where id='deca0000-0000-4000-8000-000000000001' and version=2;
 if not exists(select 1 from public.mas_hw_admin_get('deca0000-0000-4000-8000-000000000001') where status='confirmed' and confirmed_at is not null and quote_total=1045) then raise exception 'Confirmation state incorrect'; end if;
 denied:=false;begin update public.mas_hw_requests set quote=q where id='deca0000-0000-4000-8000-000000000001';exception when raise_exception then denied:=true;end;
 if not denied then raise exception 'Confirmed quotation was editable'; end if;
 q:=q||jsonb_build_object('lines','[]'::jsonb,'work_scope','Painting classroom','completion','5 working days','labor_price',500,'labor_cost',300,'delivery_price',0,'delivery_cost',0,'other_cost',0);
 update public.mas_hw_requests set status='quoted',quote=q where id='deca0002-0000-4000-8000-000000000002' returning quote_total into total;
 if total<>500 then raise exception 'Labor only contract total incorrect'; end if;
 select count(*) into ct from public.mas_hw_admin_list(0,'quoted') where id='deca0002-0000-4000-8000-000000000002';
 if ct<>1 then raise exception 'Quote history list missing test contract'; end if;
end $test$;
reset role;
rollback;
select 'PASS - role access, both request types, quotation math, optimistic version, confirmation guard and lock, history list; all test rows rolled back' as result,
 (select count(*) from public.mas_hw_requests where id::text like 'deca000%-0000-4000-8000-%') as remaining_test_rows;
