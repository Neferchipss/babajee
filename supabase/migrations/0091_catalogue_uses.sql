-- 0091: which products can't be deleted, asked before the delete dialog's
-- button rather than after it. A product that has been ordered, or is on a
-- stock bill, stays (admin_delete_product refuses it, 0050); the dialog now
-- knows that up front and offers "Archive instead" in one click.
-- Adds one function; nothing existing changes.

create or replace function public.admin_product_uses(p_products uuid[])
returns table (product_id uuid, ordered boolean, bills boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  return query
    select p.id,
           exists (select 1 from public.order_items oi join public.product_variants v on v.id = oi.variant_id where v.product_id = p.id),
           exists (select 1 from public.stock_receipt_lines sl join public.product_variants v on v.id = sl.variant_id where v.product_id = p.id)
      from public.products p
     where p.id = any (p_products);
end;
$$;

revoke all on function public.admin_product_uses(uuid[]) from public, anon;
grant execute on function public.admin_product_uses(uuid[]) to authenticated;
