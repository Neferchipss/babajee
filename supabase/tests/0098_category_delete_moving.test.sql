-- Tests for 0098 (delete a category, moving its products, in one step). Rolled back. Empty response: passed.
-- Run with: bash scripts/test-sql.sh supabase/migrations/0098_category_delete_moving.sql supabase/tests/0098_category_delete_moving.test.sql
do $$
declare
  adm uuid; a uuid; b uuid; e uuid; p1 uuid; p2 uuid; n int;
begin
  select id into adm from public.profiles where role = 'admin' and staff_role in ('owner', 'admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', adm::text, true);

  insert into public.categories (slug, name) values ('zz-0098-a', 'A') returning id into a;
  insert into public.categories (slug, name) values ('zz-0098-b', 'B') returning id into b;
  insert into public.categories (slug, name) values ('zz-0098-e', 'E') returning id into e;
  insert into public.products (category_id, slug, name, status) values (a, 'zz-0098-p1', 'One', 'draft') returning id into p1;
  insert into public.products (category_id, slug, name, status) values (a, 'zz-0098-p2', 'Two', 'archived') returning id into p2;

  -- products but nowhere valid to move them: refused, nothing changes
  begin
    perform public.admin_delete_category_moving(a, null);
    raise exception 'FAIL: needs_target';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_delete_category_moving(a, a);
    raise exception 'FAIL: not_itself';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if not exists (select 1 from public.categories where id = a) then raise exception 'FAIL: kept_on_refusal'; end if;
  if (select category_id from public.products where id = p1) <> a then raise exception 'FAIL: not_moved_on_refusal'; end if;

  -- moves every product (archived too) and deletes, together
  n := public.admin_delete_category_moving(a, b);
  if n <> 2 then raise exception 'FAIL: moved_count %', n; end if;
  if exists (select 1 from public.categories where id = a) then raise exception 'FAIL: deleted'; end if;
  if (select count(*) from public.products where id in (p1, p2) and category_id = b) <> 2 then raise exception 'FAIL: moved'; end if;

  -- an empty category: deleted, no target needed
  n := public.admin_delete_category_moving(e, null);
  if n <> 0 or exists (select 1 from public.categories where id = e) then raise exception 'FAIL: empty_deleted'; end if;

  -- a missing one is refused
  begin
    perform public.admin_delete_category_moving(gen_random_uuid(), b);
    raise exception 'FAIL: missing_refused';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- customers can't
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin
    perform public.admin_delete_category_moving(b, null);
    raise exception 'FAIL: customer_refused';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if not exists (select 1 from public.categories where id = b) then raise exception 'FAIL: customer_did_nothing'; end if;
end;
$$;
