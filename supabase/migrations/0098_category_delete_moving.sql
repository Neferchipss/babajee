-- 0098: deleting a category that has products, in one step. The admin moved
-- the products to another category and then deleted the old one in two
-- separate calls; if the delete failed, the products had already moved and
-- nothing said so. This does both together: either the products move AND the
-- category goes, or nothing changes.
-- Adds one function; nothing existing changes (the old two calls still work).

create or replace function public.admin_delete_category_moving(p_from uuid, p_to uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  moved integer := 0;
begin
  if not public.staff_can('catalog') then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.categories where id = p_from) then
    raise exception 'category_missing' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.products where category_id = p_from) then
    if p_to is null or p_to = p_from or not exists (select 1 from public.categories where id = p_to) then
      raise exception 'category_target' using errcode = '22023';
    end if;
    -- their sub-categories of the old category drop off (as a plain move does, 0063)
    update public.products set category_id = p_to where category_id = p_from;
    get diagnostics moved = row_count;
  end if;
  delete from public.categories where id = p_from;
  return moved;
end;
$$;

revoke all on function public.admin_delete_category_moving(uuid, uuid) from public, anon;
grant execute on function public.admin_delete_category_moving(uuid, uuid) to authenticated;
