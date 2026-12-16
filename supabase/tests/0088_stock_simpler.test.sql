-- Tests for 0088 (stock in without a price when there's no bill). Rolled back.
-- Empty response: passed.
-- Run with: bash scripts/test-sql.sh supabase/migrations/0088_stock_simpler.sql supabase/tests/0088_stock_simpler.test.sql
do $$
declare
  adm uuid; cat uuid; prod uuid; v uuid; box uuid; s uuid; r uuid;
  l record; st int; avg0 numeric;
begin
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);

  insert into public.categories (slug, name) values ('zz-0088', 'T 0088') returning id into cat;
  insert into public.products (category_id, slug, name, gst_rate) values (cat, 'zz-0088-p', 'Test 0088', 18) returning id into prod;
  insert into public.product_variants (product_id, label, price, stock_qty, track_stock) values (prod, 'Loose', 10, 0, false) returning id into v;
  insert into public.product_variants (product_id, label, price, unit_variant_id, pack_of) values (prod, 'Box of 12', 100, v, 12) returning id into box;

  -- no price, no bill: stock goes in, counting starts, no buying price is made up
  r := public.admin_post_receipt('quick', null, '', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 5)));
  select stock_qty into st from public.product_variants where id = v;
  if st <> 5 or not (select track_stock from public.product_variants where id = v) then raise exception 'FAIL: quick_no_price_stock %', st; end if;
  select * into l from public.stock_receipt_lines where receipt_id = r;
  if l.unit_price <> 0 or l.gst <> 0 or l.claimable then raise exception 'FAIL: quick_no_price_line'; end if;
  if exists (select 1 from public.variant_costs where variant_id = v and purchase is not null) then raise exception 'FAIL: no_price_no_average %', (select row_to_json(x) from public.variant_costs x where variant_id = v); end if;
  if (select notes from public.stock_receipts where id = r) <> 'No buying price given' then raise exception 'FAIL: note'; end if;

  -- a JSON null price works the same
  r := public.admin_post_receipt('quick', null, '', current_date, 'Shelf', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 1, 'unit_price', null)));
  if (select stock_qty from public.product_variants where id = v) <> 6 then raise exception 'FAIL: json_null'; end if;
  if (select notes from public.stock_receipts where id = r) <> 'Shelf' then raise exception 'FAIL: own_note_kept'; end if;

  -- a priced lot sets the average; a later unpriced lot leaves it alone
  perform public.admin_post_receipt('quick', null, '', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 4, 'unit_price', 20)));
  select purchase into avg0 from public.variant_costs where variant_id = v;
  if avg0 <> 20 then raise exception 'FAIL: first_price %', avg0; end if;
  perform public.admin_post_receipt('quick', null, '', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', box, 'qty', 2)));
  if (select stock_qty from public.product_variants where id = v) <> 10 + 24 then raise exception 'FAIL: box_no_price_stock'; end if;
  if (select purchase from public.variant_costs where variant_id = v) <> avg0 then raise exception 'FAIL: average_unchanged'; end if;

  -- a bill and opening stock still need a price
  s := public.admin_save_supplier(jsonb_build_object('name', 'Zz 0088'));
  begin
    perform public.admin_post_receipt('bill', s, 'ZZ88-1', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 1)));
    raise exception 'FAIL: bill_needs_price';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_post_receipt('opening', null, '', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 1)));
    raise exception 'FAIL: opening_needs_price';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_post_receipt('quick', null, '', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 1, 'unit_price', -1)));
    raise exception 'FAIL: negative_price';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- a bill with prices is as before: GST and the average
  r := public.admin_post_receipt('bill', s, 'ZZ88-2', current_date, '', jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', 2, 'unit_price', 50, 'gst_rate', 18)));
  select * into l from public.stock_receipt_lines where receipt_id = r;
  if l.unit_price <> 50 or l.gst <> 18 then raise exception 'FAIL: bill_priced'; end if;
  if (select notes from public.stock_receipts where id = r) <> '' then raise exception 'FAIL: bill_no_note'; end if;
  -- the unpriced pieces count at the average held: (34 x 20 + 2 x 50) / 36
  if (select purchase from public.variant_costs where variant_id = v) <> 21.67 then raise exception 'FAIL: average_after % ', (select purchase from public.variant_costs where variant_id = v); end if;
end $$;
select 'ok' where false;
