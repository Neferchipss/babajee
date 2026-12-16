-- Tests for 0100 (whether the shop added a customer).
-- Run with: bash scripts/test-sql.sh supabase/migrations/0100_customer_shop_added.sql supabase/tests/0100_customer_shop_added.test.sql
-- One transaction, rolled back. Empty response: passed.
do $$
declare
  adm uuid; a uuid; self uuid;
begin
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);

  -- shop_added_true: a customer typed in by the shop
  a := public.admin_add_customer('Zz Hundred', '9010000100', 'zz0100a@example.com', null, '{}');
  if public.admin_customer_shop_added(a) is not true then raise exception 'FAIL: shop_added_true'; end if;
  -- signed_up_false: someone who signed up themselves
  select u.id into self from auth.users u join public.profiles p on p.id = u.id
   where coalesce(u.raw_app_meta_data ->> 'added_by_admin', '') <> 'true' limit 1;
  if self is not null and public.admin_customer_shop_added(self) is not false then raise exception 'FAIL: signed_up_false'; end if;
  -- unknown_null
  if public.admin_customer_shop_added(gen_random_uuid()) is not null then raise exception 'FAIL: unknown_null'; end if;

  -- not_admin_null: a customer asking learns nothing
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  if public.admin_customer_shop_added(a) is not null then raise exception 'FAIL: not_admin_null'; end if;
end $$;
