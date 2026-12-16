-- Tests for 0096 (the % off sale tool remembers the price before). Rolled back. Empty response: passed.
-- Run with: bash scripts/test-sql.sh supabase/migrations/0096_sale_tool.sql supabase/tests/0096_sale_tool.test.sql
do $$
declare
  adm uuid; cat uuid; p uuid; plain uuid; mrp uuid; tiny uuid; r record; n int; x record;
begin
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);

  insert into public.categories (slug, name) values ('zz-0096', 'T') returning id into cat;
  insert into public.products (category_id, slug, name, status) values (cat, 'zz-0096', 'Sale test', 'draft') returning id into p;
  insert into public.product_variants (product_id, label, price) values (p, 'Plain', 100) returning id into plain;
  -- sells below its printed MRP already: not a tool sale
  insert into public.product_variants (product_id, label, price, compare_at) values (p, 'Below MRP', 80, 120) returning id into mrp;
  insert into public.product_variants (product_id, label, price) values (p, 'Tiny', 1) returning id into tiny;

  -- 20% off: 100 -> 80 with 100 struck through; 80 (MRP 120) -> 64 with 80 struck through
  select count(*) into n from public.admin_start_sale(array[plain, mrp, tiny], 20) s where s.ok;
  if n <> 2 then raise exception 'FAIL: two_started %', n; end if;
  select * into x from public.product_variants where id = plain;
  if x.price <> 80 or x.compare_at <> 100 or x.sale_before_price <> 100 or x.sale_before_compare is not null then raise exception 'FAIL: plain_sale % %', x.price, x.compare_at; end if;
  select * into x from public.product_variants where id = mrp;
  if x.price <> 64 or x.compare_at <> 80 or x.sale_before_price <> 80 or x.sale_before_compare <> 120 then raise exception 'FAIL: mrp_sale % %', x.price, x.compare_at; end if;
  select * into x from public.product_variants where id = tiny;
  if x.price <> 1 or x.sale_before_price is not null then raise exception 'FAIL: tiny_untouched'; end if;

  -- a second sale is off the regular price, and keeps what it had first
  perform * from public.admin_start_sale(array[plain], 50);
  select * into x from public.product_variants where id = plain;
  if x.price <> 50 or x.compare_at <> 100 or x.sale_before_price <> 100 then raise exception 'FAIL: second_sale % %', x.price, x.compare_at; end if;

  -- ending puts back the price before, never the MRP
  select count(*) into n from public.admin_end_sale(array[plain, mrp, tiny]) s where s.ok;
  if n <> 2 then raise exception 'FAIL: two_ended %', n; end if;
  select * into x from public.product_variants where id = plain;
  if x.price <> 100 or x.compare_at is not null or x.sale_before_price is not null then raise exception 'FAIL: plain_back % %', x.price, x.compare_at; end if;
  select * into x from public.product_variants where id = mrp;
  if x.price <> 80 or x.compare_at <> 120 or x.sale_before_price is not null then raise exception 'FAIL: mrp_back % %', x.price, x.compare_at; end if;

  -- keep the sale price: the old MRP comes back only if it's above it
  perform * from public.admin_start_sale(array[plain], 10);
  perform * from public.admin_end_sale(array[plain], true);
  select * into x from public.product_variants where id = plain;
  if x.price <> 90 or x.compare_at is not null or x.sale_before_price is not null then raise exception 'FAIL: keep % %', x.price, x.compare_at; end if;

  -- a bad percentage is refused
  begin
    perform * from public.admin_start_sale(array[plain], 95);
    raise exception 'FAIL: pct_refused';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- customers can't
  select id into r from public.profiles where role = 'customer' limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', r.id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', r.id::text, true);
  begin
    perform * from public.admin_start_sale(array[plain], 20);
    raise exception 'FAIL: customer_refused';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end;
$$;
