-- Tests for 0089 (orders, fewer dead ends). Rolled back. Empty response: passed.
-- Run with: bash scripts/test-sql.sh supabase/migrations/0089_orders_simpler.sql supabase/tests/0089_orders_simpler.test.sql
do $$
declare
  adm uuid; cat uuid; p uuid; a uuid;
  r record; o record; n int; sh record;
begin
  update public.email_config set enabled = false where id = 1;
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);
  update public.store_settings set gst_rate = 18, gst_inclusive = true, store_state = 'Maharashtra', store_address = 'Shop 4, Crawford Market, Mumbai 400001' where id = 1;

  insert into public.categories (slug, name) values ('zz-0089', 'T') returning id into cat;
  insert into public.products (category_id, slug, name, status, gst_rate) values (cat, 'zz-0089', 'Orders simpler', 'published', 18) returning id into p;
  insert into public.product_variants (product_id, label, price, stock_qty, track_stock) values (p, 'Loose', 100, 0, false) returning id into a;

  -- 2. a pickup order: no address asked, the shop's state and pincode, no delivery charge, unpaid
  select * into r from public.admin_create_pickup_order(null, '{"name":"Walk In","phone":"9800000000"}'::jsonb, jsonb_build_array(jsonb_build_object('variant', a, 'qty', 2)), 'collects Friday', '');
  select * into o from public.orders where id = r.order_id;
  if o.address_line1 <> 'Collect from the shop' or o.address_state <> 'Maharashtra' or o.address_pincode <> '400001' or o.address_city <> '' then
    raise exception 'FAIL: pickup_address % % % %', o.address_line1, o.address_state, o.address_pincode, o.address_city;
  end if;
  if o.shipping <> 0 or o.status <> 'pending' or o.total <> 200 then raise exception 'FAIL: pickup_money % % %', o.shipping, o.status, o.total; end if;
  -- then marked paid with a method, as the forms do
  perform public.admin_mark_paid(o.id, 'Card', '', null, '');
  if (select method from public.payments where order_id = o.id and status = 'captured' limit 1) <> 'Card' then raise exception 'FAIL: pickup_paid_method'; end if;
  -- no shop state: a clear refusal
  update public.store_settings set store_state = '' where id = 1;
  begin
    perform * from public.admin_create_pickup_order(null, '{"name":"Walk In","phone":"9800000000"}'::jsonb, jsonb_build_array(jsonb_build_object('variant', a, 'qty', 1)));
    raise exception 'FAIL: pickup_needs_state';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update public.store_settings set store_state = 'Maharashtra' where id = 1;

  -- 1. tracking: refused before shipping
  begin
    perform public.admin_set_tracking(o.id, 'DTDC', 'X1');
    raise exception 'FAIL: tracking_before_ship';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_update_order(o.id, 'shipped', '', 'Delhivery', 'WRONG1', false);
  n := (select count(*) from public.order_events where order_id = o.id);
  perform public.admin_set_tracking(o.id, 'Blue Dart', 'RIGHT2');
  select * into sh from public.shipments where order_id = o.id;
  if sh.carrier <> 'Blue Dart' or sh.tracking_number <> 'RIGHT2' then raise exception 'FAIL: tracking_saved % %', sh.carrier, sh.tracking_number; end if;
  if (select status from public.orders where id = o.id) <> 'shipped' then raise exception 'FAIL: tracking_status'; end if;
  if (select count(*) from public.order_events where order_id = o.id) <> n + 1 then raise exception 'FAIL: tracking_one_event'; end if;
  if not exists (select 1 from public.order_events where order_id = o.id and status = 'tracking' and note like 'Blue Dart RIGHT2 · was Delhivery WRONG1') then
    raise exception 'FAIL: tracking_note %', (select note from public.order_events where order_id = o.id and status = 'tracking' limit 1);
  end if;
  -- the same again changes nothing
  perform public.admin_set_tracking(o.id, 'Blue Dart', 'RIGHT2');
  if (select count(*) from public.order_events where order_id = o.id) <> n + 1 then raise exception 'FAIL: tracking_same_twice'; end if;
  -- both blank is refused
  begin
    perform public.admin_set_tracking(o.id, ' ', '');
    raise exception 'FAIL: tracking_blank';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- 3. Card is offered by default
  if (select payment_methods from public.store_settings where id = 1) = array['UPI', 'Bank transfer', 'Cash'] then
    raise exception 'FAIL: card_default';
  end if;
  if (select column_default from information_schema.columns where table_schema = 'public' and table_name = 'store_settings' and column_name = 'payment_methods') not like '%Card%' then
    raise exception 'FAIL: card_column_default';
  end if;

  -- only admins
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
  begin
    perform public.admin_set_tracking(o.id, 'DTDC', 'X');
    raise exception 'FAIL: tracking_admin_only';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end;
$$;
