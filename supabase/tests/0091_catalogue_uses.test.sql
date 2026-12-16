-- Tests for 0091 (which products can't be deleted). Rolled back. Empty response: passed.
-- Run with: bash scripts/test-sql.sh supabase/migrations/0091_catalogue_uses.sql supabase/tests/0091_catalogue_uses.test.sql
do $$
declare
  adm uuid; cat uuid; fresh uuid; sold uuid; v uuid; r record; n int;
begin
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);

  insert into public.categories (slug, name) values ('zz-0091', 'T') returning id into cat;
  insert into public.products (category_id, slug, name, status) values (cat, 'zz-0091-a', 'Fresh', 'draft') returning id into fresh;
  insert into public.product_variants (product_id, label, price) values (fresh, 'Default', 10);
  -- an existing ordered product, if the shop has one
  select pv.product_id into sold from public.order_items oi join public.product_variants pv on pv.id = oi.variant_id limit 1;

  select count(*) into n from public.admin_product_uses(array[fresh]);
  if n <> 1 then raise exception 'FAIL: one_row %', n; end if;
  select * into r from public.admin_product_uses(array[fresh]);
  if r.ordered or r.bills then raise exception 'FAIL: fresh_is_free'; end if;

  if sold is not null then
    select * into r from public.admin_product_uses(array[sold]);
    if not r.ordered then raise exception 'FAIL: sold_is_ordered'; end if;
  end if;

  -- an unknown id gives no row; an empty list gives none
  select count(*) into n from public.admin_product_uses(array[gen_random_uuid()]);
  if n <> 0 then raise exception 'FAIL: unknown_id'; end if;

  -- products moved together to another category (the bulk move is a plain update)
  update public.products set category_id = (select id from public.categories where id <> cat limit 1) where id = fresh;
  if (select category_id from public.products where id = fresh) = cat then raise exception 'FAIL: moved'; end if;
  delete from public.categories where id = cat;

  -- customers can't ask
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin
    perform * from public.admin_product_uses(array[fresh]);
    raise exception 'FAIL: customer_refused';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end;
$$;
