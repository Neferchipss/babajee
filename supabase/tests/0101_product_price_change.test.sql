-- Tests for 0101 (Price change allowed, per product). Rolled back. Empty response: passed.
-- Run with: bash scripts/test-sql.sh supabase/migrations/0101_product_price_change.sql supabase/tests/0101_product_price_change.test.sql
do $$
declare
  adm uuid; cat uuid; p uuid; q uuid; a uuid; b uuid; r record; got numeric;
begin
  update public.email_config set enabled = false where id = 1;
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);
  -- the shop doesn't allow typed prices or discounts; no drawer needed
  update public.store_settings
     set gst_rate = 18, gst_inclusive = true, payment_methods = array['UPI', 'Cash'],
         counter_methods = '{}', counter_cash_method = 'Cash', counter_drawer = false,
         counter_discounts = false, counter_max_discount = 0, counter_price_change = false, counter_negative_stock = true
   where id = 1;

  insert into public.categories (slug, name) values ('zz-0101', 'T') returning id into cat;
  insert into public.products (category_id, slug, name, status) values (cat, 'zz-0101-a', 'Fixed price', 'published') returning id into p;
  insert into public.products (category_id, slug, name, status, price_change) values (cat, 'zz-0101-b', 'Any price', 'published', true) returning id into q;
  insert into public.product_variants (product_id, label, price, stock_qty, track_stock) values (p, 'Default', 100, 5, true) returning id into a;
  insert into public.product_variants (product_id, label, price, stock_qty, track_stock) values (q, 'Default', 100, 5, true) returning id into b;

  -- default_off: a new product doesn't allow it
  if (select price_change from public.products where id = p) then raise exception 'FAIL: default_off'; end if;

  -- refused_without_switch: a typed price on a product without the switch
  begin
    perform * from public.counter_sale(jsonb_build_array(jsonb_build_object('variant', a, 'qty', 1, 'price', 120)), '[{"method":"Cash","amount":120}]'::jsonb);
    raise exception 'FAIL: refused_without_switch';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- allowed_with_switch: higher and lower prices on the product with the switch
  select * into r from public.counter_sale(jsonb_build_array(jsonb_build_object('variant', b, 'qty', 1, 'price', 120)), '[{"method":"Cash","amount":120}]'::jsonb);
  select oi.unit_price into got from public.order_items oi where oi.order_id = r.order_id;
  if got is distinct from 120 then raise exception 'FAIL: allowed_with_switch_higher (%)', got; end if;
  select * into r from public.counter_sale(jsonb_build_array(jsonb_build_object('variant', b, 'qty', 1, 'price', 80)), '[{"method":"Cash","amount":80}]'::jsonb);
  select oi.unit_price into got from public.order_items oi where oi.order_id = r.order_id;
  if got is distinct from 80 then raise exception 'FAIL: allowed_with_switch_lower (%)', got; end if;

  -- listed_price_always_fine: the product without the switch still sells at its price
  perform * from public.counter_sale(jsonb_build_array(jsonb_build_object('variant', a, 'qty', 1)), '[{"method":"Cash","amount":100}]'::jsonb);

  -- shop_setting_still_works: the shop setting on allows every product
  update public.store_settings set counter_price_change = true where id = 1;
  perform * from public.counter_sale(jsonb_build_array(jsonb_build_object('variant', a, 'qty', 1, 'price', 90)), '[{"method":"Cash","amount":90}]'::jsonb);
end $$;
