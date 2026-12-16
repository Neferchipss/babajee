-- 0096: the "% off" sale tool (Promotions, both designs) remembers what each
-- option had before it started, so only sales it started count as "on sale"
-- and ending one puts back exactly that price (never the printed MRP, which
-- would raise a product that already sold below it). Two columns and two
-- functions; nothing existing changes, and an option the tool never touched
-- has both columns empty.

alter table public.product_variants
  add column if not exists sale_before_price numeric(10, 2),
  add column if not exists sale_before_compare numeric(10, 2);
alter table public.product_variants drop constraint if exists product_variants_sale_before_check;
alter table public.product_variants add constraint product_variants_sale_before_check
  check (sale_before_price is null or sale_before_price > 0);
comment on column public.product_variants.sale_before_price is 'The price before the % off sale tool started a sale on this option; null: not on a tool sale.';
comment on column public.product_variants.sale_before_compare is 'The struck-through MRP before the sale started (null: none), put back when the sale ends.';

-- Start p_pct% off on the options: each sells for its regular price (the
-- price before any tool sale) less p_pct, to the rupee, at least 1, with the
-- regular price struck through. An option already on a tool sale keeps what
-- it had before the first one. Returns one row per option asked for: ok false
-- when there's no saving after rounding (or the option isn't there).
create or replace function public.admin_start_sale(p_variants uuid[], p_pct numeric)
returns table (variant_id uuid, ok boolean, price numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  regular numeric;
  np numeric;
begin
  if not public.staff_can('catalog') then
    raise exception 'Only catalogue staff change prices.' using errcode = '42501';
  end if;
  if p_pct is null or p_pct < 1 or p_pct > 90 then
    raise exception 'Type a percentage from 1 to 90.' using errcode = '22023';
  end if;
  for v in select x.id, x.price, x.compare_at, x.sale_before_price, x.sale_before_compare
             from public.product_variants x where x.id = any (p_variants) for update loop
    regular := coalesce(v.sale_before_price, v.price);
    np := greatest(1, round(regular * (1 - p_pct / 100)));
    if regular > 0 and np < regular then
      update public.product_variants x
         set sale_before_price = regular,
             sale_before_compare = case when v.sale_before_price is null then v.compare_at else v.sale_before_compare end,
             price = np,
             compare_at = regular
       where x.id = v.id;
      variant_id := v.id; ok := true; price := np;
    else
      variant_id := v.id; ok := false; price := v.price;
    end if;
    return next;
  end loop;
  -- asked for but not found
  return query select u, false, null::numeric from unnest(p_variants) u
                where not exists (select 1 from public.product_variants x where x.id = u);
end;
$$;
revoke all on function public.admin_start_sale(uuid[], numeric) from public, anon;
grant execute on function public.admin_start_sale(uuid[], numeric) to authenticated;

-- End the tool's sale on the options: the price and MRP go back to what they
-- were before it started (p_keep: keep today's sale price as the new price,
-- with the old MRP back). Options not on a tool sale are left alone (ok false).
create or replace function public.admin_end_sale(p_variants uuid[], p_keep boolean default false)
returns table (variant_id uuid, ok boolean, price numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  if not public.staff_can('catalog') then
    raise exception 'Only catalogue staff change prices.' using errcode = '42501';
  end if;
  for v in select x.id, x.price, x.sale_before_price, x.sale_before_compare
             from public.product_variants x where x.id = any (p_variants) for update loop
    if v.sale_before_price is null then
      variant_id := v.id; ok := false; price := v.price;
    else
      update public.product_variants x
         set price = case when p_keep then v.price else v.sale_before_price end,
             compare_at = case when v.sale_before_compare is not null and v.sale_before_compare > (case when p_keep then v.price else v.sale_before_price end)
                               then v.sale_before_compare end,
             sale_before_price = null,
             sale_before_compare = null
       where x.id = v.id;
      variant_id := v.id; ok := true; price := case when p_keep then v.price else v.sale_before_price end;
    end if;
    return next;
  end loop;
end;
$$;
revoke all on function public.admin_end_sale(uuid[], boolean) from public, anon;
grant execute on function public.admin_end_sale(uuid[], boolean) to authenticated;
