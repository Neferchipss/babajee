-- Adding stock without a supplier bill no longer needs a price (0088).
-- A 'quick' line may leave unit_price out (or null): it is kept at 0 with no
-- GST, the average buying price is left as it was (the pieces count at the
-- old average, or the option still has no buying price), and the receipt's
-- note says no price was given. Bills and opening stock still need a price.
-- The line is marked priced = false and recost_variant (0061) skips it.
-- Same signatures as before (0050/0061/0064, staff check from 0077).
--
-- Re-run safe.

-- ---------------------------------------------------------------- 1. which lines have a price
alter table public.stock_receipt_lines add column if not exists priced boolean not null default true;

-- ---------------------------------------------------------------- 2. the average skips unpriced lots
-- As 0061, but a line with no price isn't a "live" lot: its pieces join the
-- stock at the average already held.
create or replace function public.recost_variant(p_variant uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  m record;
  rate numeric;
  g_receipt uuid;
  g_stock numeric := 0;
  g_qty numeric := 0;
  g_sum numeric := 0;
  g_gst numeric := 0;
  avg numeric;
  avg_g numeric;
  g_itc numeric := 0;
  avg_c numeric;
  seen boolean := false;
  u uuid;
begin
  -- a box keeps no average of its own: its loose option does (0061)
  select pv.unit_variant_id into u from public.product_variants pv where pv.id = p_variant;
  if u is not null then
    perform public.recost_variant(u);
    return;
  end if;
  select coalesce(public.product_gst(pv.product_id), 0) into rate from public.product_variants pv where pv.id = p_variant;
  for m in
    with mv as (
      select sm.id, sm.created_at, sm.reason, sm.receipt_id, sm.delta, sm.qty_after,
             row_number() over (partition by sm.receipt_id, sm.reason order by sm.created_at, sm.id) rn
        from public.stock_movements sm
       where sm.variant_id = p_variant),
    -- its own lines, and its boxes' lines in pieces (0061)
    ln as (
      select sl.receipt_id, sl.priced, sl.qty * pv.pack_of as qty, sl.unit_price / pv.pack_of as unit_price, sl.gst, sl.claimable,
             row_number() over (partition by sl.receipt_id order by sl.created_at, sl.id) rn
        from public.stock_receipt_lines sl join public.product_variants pv on pv.id = sl.variant_id
       where sl.variant_id = p_variant or pv.unit_variant_id = p_variant)
    select mv.created_at, mv.id, mv.delta, mv.qty_after, mv.receipt_id,
           -- a lot added with no price doesn't move the average (0088)
           coalesce(mv.reason = 'stock_in' and r.status = 'posted' and ln.qty is not null and ln.priced, false) as live,
           ln.qty, ln.unit_price, ln.gst, ln.claimable, false as fix, null::numeric as fix_price, null::numeric as fix_gst
      from mv
      left join public.stock_receipts r on r.id = mv.receipt_id
      left join ln on ln.receipt_id = mv.receipt_id and ln.rn = mv.rn and mv.reason = 'stock_in'
    union all
    select pc.created_at, pc.id, 0, 0, null, false, null, null, null, null, true, pc.purchase, pc.gst_paid
      from public.purchase_corrections pc
     where pc.variant_id = p_variant
     order by 1, 2
  loop
    if m.live and g_receipt is not distinct from m.receipt_id then
      g_qty := g_qty + m.qty;
      g_sum := g_sum + m.qty * m.unit_price;
      g_gst := g_gst + coalesce(m.gst, 0);
      g_itc := g_itc + case when m.claimable then coalesce(m.gst, 0) else 0 end;
      continue;
    end if;
    if g_receipt is not null then
      -- the claimable part, averaged the same way; before any bill (a typed
      -- price) all the GST paid counts as claimable (0059)
      avg_c := round(case when avg is null then g_itc / g_qty
                          else (g_stock * coalesce(avg_c, avg_g, avg * rate / 100) + g_itc) / (g_stock + g_qty) end, 2);
      avg_g := round(case when avg is null then g_gst / g_qty
                          else (g_stock * coalesce(avg_g, avg * rate / 100) + g_gst) / (g_stock + g_qty) end, 2);
      avg := round(case when avg is null then g_sum / g_qty
                        else (g_stock * avg + g_sum) / (g_stock + g_qty) end, 2);
      seen := true;
      g_receipt := null;
    end if;
    if m.fix then
      -- a correction: the average starts again from here
      avg := m.fix_price;
      avg_g := m.fix_gst;
      avg_c := m.fix_gst;
      seen := true;
    elsif m.live then
      g_receipt := m.receipt_id;
      g_stock := greatest(m.qty_after - m.delta, 0);
      g_qty := m.qty;
      g_sum := m.qty * m.unit_price;
      g_gst := coalesce(m.gst, 0);
      g_itc := case when m.claimable then coalesce(m.gst, 0) else 0 end;
    end if;
  end loop;
  if g_receipt is not null then
    avg_c := round(case when avg is null then g_itc / g_qty
                        else (g_stock * coalesce(avg_c, avg_g, avg * rate / 100) + g_itc) / (g_stock + g_qty) end, 2);
    avg_g := round(case when avg is null then g_gst / g_qty
                        else (g_stock * coalesce(avg_g, avg * rate / 100) + g_gst) / (g_stock + g_qty) end, 2);
    avg := round(case when avg is null then g_sum / g_qty
                      else (g_stock * avg + g_sum) / (g_stock + g_qty) end, 2);
    seen := true;
  end if;
  if not seen then
    return;
  end if;
  insert into public.variant_costs (variant_id, cost, purchase, gst_paid, gst_claimable)
  values (p_variant, 0, avg, avg_g, avg_c)
  on conflict (variant_id) do update set purchase = excluded.purchase, gst_paid = excluded.gst_paid, gst_claimable = excluded.gst_claimable;
end;
$$;

-- ---------------------------------------------------------------- 3. posting
create or replace function public.admin_post_receipt(p_kind text, p_supplier uuid, p_bill_no text, p_bill_date date, p_notes text, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  rid uuid;
  bno text := btrim(coalesce(p_bill_no, ''));
  sup text := '';
  shop text := '';
  inter boolean;
  known boolean;
  claim boolean;
  e jsonb;
  v record;
  qty int;
  price numeric;
  rate numeric;
  g numeric;
  c numeric;
  s numeric;
  i numeric;
  stock_now int;
  old_price numeric;
  new_price numeric;
  pk int;
  priced boolean;
  unpriced boolean := false;
begin
  if not public.staff_can('catalog') then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('bill', 'opening', 'quick') then
    raise exception 'Unknown kind of stock in.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one line.' using errcode = '22023';
  end if;
  if p_kind = 'bill' then
    if p_supplier is null then
      raise exception 'A bill needs a supplier.' using errcode = '22023';
    end if;
    if bno = '' then
      raise exception 'A bill needs its bill number.' using errcode = '22023';
    end if;
    select s2.gstin into sup from public.suppliers s2 where s2.id = p_supplier;
    if not found then
      raise exception 'Supplier not found.' using errcode = 'P0002';
    end if;
  else
    p_supplier := null;
    if p_kind = 'opening' then
      bno := '';
    end if;
  end if;
  -- input credit needs a bill from a GST-registered supplier
  claim := p_kind = 'bill' and btrim(coalesce(sup, '')) <> '';
  -- the shop's state code: its GSTIN's first two digits; no GSTIN yet: its
  -- state in Settings (Maharashtra, 27) (0064)
  select coalesce(nullif(left(btrim(coalesce(st.gstin, '')), 2), ''), public.gst_state_code(st.store_state), '27') into shop
    from public.store_settings st where st.id = 1;
  known := length(coalesce(sup, '')) >= 2 and length(shop) >= 2;
  inter := known and left(sup, 2) <> left(shop, 2);

  if p_kind = 'bill' then
    select r.id into rid from public.stock_receipts r
     where r.kind = 'bill' and r.status = 'posted' and r.supplier_id = p_supplier and lower(r.bill_no) = lower(bno)
     for update;
  end if;
  if rid is null then
    insert into public.stock_receipts (kind, supplier_id, bill_no, bill_date, notes, actor_id)
    values (p_kind, p_supplier, bno, coalesce(p_bill_date, current_date), btrim(coalesce(p_notes, '')), (select auth.uid()))
    returning id into rid;
  end if;

  for e in select x from jsonb_array_elements(p_lines) x loop
    qty := (e ->> 'qty')::int;
    -- to the paisa before GST and the average are worked out
    price := round(nullif(btrim(coalesce(e ->> 'unit_price', '')), '')::numeric, 2);
    -- no bill, no price: the cost is unknown (0088)
    priced := price is not null;
    if not priced and p_kind = 'quick' then
      price := 0;
      unpriced := true;
    end if;
    if qty is null or qty <= 0 then
      raise exception 'Each line needs a quantity above zero.' using errcode = '22023';
    end if;
    if price is null or price < 0 then
      raise exception 'Each line needs a price.' using errcode = '22023';
    end if;
    select pv.id, pv.product_id, pv.stock_qty, pv.track_stock, pv.unit_variant_id, pv.pack_of into v
      from public.product_variants pv where pv.id = (e ->> 'variant_id')::uuid for update;
    if v.id is null then
      raise exception 'An option on this bill no longer exists.' using errcode = 'P0002';
    end if;
    rate := coalesce((e ->> 'gst_rate')::numeric, public.product_gst(v.product_id), 0);
    if rate < 0 or rate > 100 then
      raise exception 'GST must be between 0%% and 100%%.' using errcode = '22023';
    end if;
    g := round(qty * price * rate / 100, 2);
    if not known then
      c := 0; s := 0; i := 0;
    elsif inter then
      c := 0; s := 0; i := g;
    else
      c := round(g / 2, 2); s := g - c; i := 0;
    end if;
    insert into public.stock_receipt_lines (receipt_id, variant_id, qty, unit_price, gst_rate, gst, cgst, sgst, igst, claimable, priced, created_at)
    values (rid, v.id, qty, price, rate, g, c, s, i, claim, priced, clock_timestamp());

    -- a box (0061): the line stays as billed, boxes at the box price with its
    -- GST to the paisa; the stock and the average move on the loose pieces
    if v.unit_variant_id is not null then
      pk := v.pack_of;
      select pv.id, pv.product_id, pv.stock_qty, pv.track_stock, pv.unit_variant_id, pv.pack_of into v
        from public.product_variants pv where pv.id = v.unit_variant_id for update;
      qty := qty * pk;
      price := price / pk;
    end if;

    -- the average moves with the stock actually on the shelf, before this lot is added
    -- an option not counting stock yet holds nothing: its stock_qty is meaningless
    stock_now := case when v.track_stock then greatest(v.stock_qty, 0) else 0 end;
    -- an unknown price leaves the average alone (0088)
    if priced then
      select vc.purchase into old_price from public.variant_costs vc where vc.variant_id = v.id;
      new_price := case when old_price is null then price
                        else round((stock_now * old_price + qty * price) / (stock_now + qty), 2) end;
      insert into public.variant_costs (variant_id, cost, purchase)
      values (v.id, 0, new_price)
      on conflict (variant_id) do update set purchase = excluded.purchase;
    end if;

    perform set_config('babajee.stock_reason', 'stock_in', true);
    perform set_config('babajee.receipt_id', rid::text, true);
    perform set_config('babajee.stock_note', '', true);
    if v.track_stock then
      update public.product_variants set stock_qty = stock_qty + qty where id = v.id;
    else
      -- first stock in: the count starts at exactly this lot, and the movement
      -- reads +qty, qty after = qty (a start from 0), not the old meaningless number
      update public.product_variants set stock_qty = qty, track_stock = true where id = v.id;
      if v.stock_qty = qty then
        insert into public.stock_movements (variant_id, delta, qty_after, reason, receipt_id, note, actor_id, created_at)
        values (v.id, qty, qty, 'stock_in', rid, '', (select auth.uid()), clock_timestamp());
      else
        update public.stock_movements set delta = qty
         where id = (select sm.id from public.stock_movements sm
                      where sm.variant_id = v.id and sm.receipt_id = rid and sm.reason = 'stock_in'
                      order by sm.created_at desc, sm.id desc limit 1);
      end if;
    end if;
    perform set_config('babajee.stock_reason', '', true);
    perform set_config('babajee.receipt_id', '', true);
  end loop;
  if unpriced then
    update public.stock_receipts set notes = 'No buying price given' where id = rid and btrim(notes) = '';
  end if;
  return rid;
end;
$$;
