-- Tests for 0090 (the shop edits a customer's phone, email and addresses).
-- Run with: bash scripts/test-sql.sh supabase/migrations/0090_customer_contact.sql supabase/tests/0090_customer_contact.test.sql
-- One transaction, rolled back. Empty response: passed.
do $$
declare
  adm uuid; a uuid; b uuid; real_cust uuid; addr uuid; addr2 uuid; n int; got boolean; r record;
begin
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);

  -- add_keeps_city_without_street: no street, the rest is kept
  a := public.admin_add_customer('Zz Ninety', '+91 90900 00001', 'zz0090a@example.com', '{"line1":"","line2":"Baner","city":"Pune","state":"Maharashtra","pincode":"411045"}'::jsonb, '{}');
  select * into r from public.addresses where profile_id = a;
  if r is null or r.city <> 'Pune' or r.pincode <> '411045' or r.line2 <> 'Baner' or not r.is_default then raise exception 'FAIL: add_keeps_city_without_street'; end if;
  -- add_bad_pin_refused
  got := false;
  begin
    perform public.admin_add_customer('Zz Bad pin', '9090000009', '', '{"city":"Pune","pincode":"4110"}'::jsonb, '{}');
  exception when others then got := sqlerrm like 'A pin code%'; end;
  if not got then raise exception 'FAIL: add_bad_pin_refused'; end if;
  -- add_no_address_still_none
  b := public.admin_add_customer('Zz Second', '9090000002', 'zz0090b@example.com', '{"line1":"","city":"","state":"","pincode":""}'::jsonb, '{}');
  if exists (select 1 from public.addresses where profile_id = b) then raise exception 'FAIL: add_no_address_still_none'; end if;

  -- phone_change_ok
  perform public.admin_update_customer_contact(a, '{"phone":"98220 00090"}'::jsonb);
  if (select phone from public.profiles where id = a) <> '98220 00090' then raise exception 'FAIL: phone_change_ok'; end if;
  -- phone_taken_refused: another customer's number, written differently
  got := false;
  begin
    perform public.admin_update_customer_contact(b, '{"phone":"+91-9822000090"}'::jsonb);
  exception when others then got := sqlerrm = 'Someone with that phone number is already a customer.'; end;
  if not got then raise exception 'FAIL: phone_taken_refused'; end if;
  -- phone_same_own_ok: their own number again is fine
  perform public.admin_update_customer_contact(a, '{"phone":"+91 98220 00090"}'::jsonb);
  -- phone_short_refused
  got := false;
  begin
    perform public.admin_update_customer_contact(a, '{"phone":"12345"}'::jsonb);
  exception when others then got := sqlerrm like 'A phone number needs%'; end;
  if not got then raise exception 'FAIL: phone_short_refused'; end if;

  -- email_change_ok on a shop-added account
  perform public.admin_update_customer_contact(a, '{"email":"ZZ0090new@Example.com"}'::jsonb);
  if (select email from auth.users where id = a) <> 'zz0090new@example.com' then raise exception 'FAIL: email_change_ok'; end if;
  -- email_taken_refused
  got := false;
  begin
    perform public.admin_update_customer_contact(b, '{"email":"zz0090new@example.com"}'::jsonb);
  exception when others then got := sqlerrm = 'Someone with that email already has an account.'; end;
  if not got then raise exception 'FAIL: email_taken_refused'; end if;
  -- email_bad_refused
  got := false;
  begin
    perform public.admin_update_customer_contact(b, '{"email":"not-an-email"}'::jsonb);
  exception when others then got := sqlerrm like 'That email%'; end;
  if not got then raise exception 'FAIL: email_bad_refused'; end if;
  -- both_empty_refused
  got := false;
  begin
    perform public.admin_update_customer_contact(b, '{"email":"","phone":""}'::jsonb);
  exception when others then got := sqlerrm like 'Keep a phone%'; end;
  if not got then raise exception 'FAIL: both_empty_refused'; end if;
  -- real_account_email_kept: a customer who signs in keeps their email
  select p.id into real_cust from public.profiles p join auth.users u on u.id = p.id
   where coalesce(u.raw_app_meta_data ->> 'added_by_admin', '') <> 'true' and u.email is not null limit 1;
  if real_cust is not null then
    got := false;
    begin
      perform public.admin_update_customer_contact(real_cust, '{"email":"zz0090other@example.com"}'::jsonb);
    exception when others then got := sqlerrm like 'This customer signs in%'; end;
    if not got then raise exception 'FAIL: real_account_email_kept'; end if;
  end if;

  -- address_add_city_only
  addr := public.admin_save_customer_address(b, '{"city":"Nashik","state":"Maharashtra"}'::jsonb);
  select * into r from public.addresses where id = addr;
  if r.city <> 'Nashik' or r.line1 <> '' or not r.is_default or r.recipient_name <> 'Zz Second' or r.phone <> '9090000002' then raise exception 'FAIL: address_add_city_only'; end if;
  -- address_edit
  perform public.admin_save_customer_address(b, jsonb_build_object('id', addr, 'line1', '12 MG Road', 'city', 'Nashik', 'state', 'Maharashtra', 'pincode', '422001'));
  if (select line1 || '|' || pincode from public.addresses where id = addr) <> '12 MG Road|422001' then raise exception 'FAIL: address_edit'; end if;
  -- address_second_default_moves
  addr2 := public.admin_save_customer_address(b, '{"line1":"Shop 4","city":"Pune","is_default":true,"label":"Work"}'::jsonb);
  if not (select is_default from public.addresses where id = addr2) or (select is_default from public.addresses where id = addr) then raise exception 'FAIL: address_second_default_moves'; end if;
  -- address_empty_refused
  got := false;
  begin
    perform public.admin_save_customer_address(b, '{"line1":" "}'::jsonb);
  exception when others then got := sqlerrm like 'Type at least%'; end;
  if not got then raise exception 'FAIL: address_empty_refused'; end if;
  -- address_wrong_customer_refused
  got := false;
  begin
    perform public.admin_save_customer_address(a, jsonb_build_object('id', addr, 'city', 'X'));
  exception when others then got := sqlerrm like 'That address isn%'; end;
  if not got then raise exception 'FAIL: address_wrong_customer_refused'; end if;
  -- address_delete_default_passes_on
  perform public.admin_delete_customer_address(addr2);
  if exists (select 1 from public.addresses where id = addr2) or not (select is_default from public.addresses where id = addr) then raise exception 'FAIL: address_delete_default_passes_on'; end if;

  -- old_update_customer_still_works (0066's signature)
  perform public.admin_update_customer(b, '{"customer_type":"business","business_name":"Zz Traders","gstin":"27ABCDE1234F1Z5"}'::jsonb);
  if (select gstin from public.profiles where id = b) <> '27ABCDE1234F1Z5' then raise exception 'FAIL: old_update_customer_still_works'; end if;

  -- not_admin_refused
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  got := false;
  begin
    perform public.admin_save_customer_address(b, '{"city":"Pune"}'::jsonb);
  exception when others then got := sqlerrm = 'Admins only.'; end;
  if not got then raise exception 'FAIL: not_admin_refused'; end if;
end;
$$;
