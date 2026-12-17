-- 0101: "Price change allowed" on a product, as in Aronium.
--
-- products.price_change: staff at the till may type a different price for
-- this product (higher or lower), even when Settings › Counter › "Allow
-- typing any price" is off for the shop. When the shop setting is on, every
-- product's price can be changed, as before. Default off: nothing existing
-- changes.
--
-- counter_sale is 0086's, with one change: the price check allows a typed
-- price when the shop allows it or the product does.

alter table public.products
  add column if not exists price_change boolean not null default false;

create or replace function public.counter_sale(
  p_lines jsonb,
  p_payments jsonb,
  p_customer uuid default null,
  p_contact jsonb default '{}'::jsonb,
  p_gstin text default '',
  p_notes text default '',
  p_key text default null)
returns table (order_id uuid, order_number text, change numeric)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  s record;
  sess uuid;
  ln jsonb;
  v record;
  n int;
  price numeric(10, 2);
  sub numeric(10, 2) := 0;
  lines jsonb := '[]'::jsonb;
  o_id uuid;
  o_no text;
  oi_id uuid;
  tot numeric(10, 2);
  allowed text[];
  pay jsonb;
  pays jsonb := '[]'::jsonb;
  paid_sum numeric(10, 2) := 0;
  cash_sum numeric(10, 2) := 0;
  owe numeric(10, 2) := 0;
  lim numeric;
  over numeric(10, 2);
  left_over numeric(10, 2);
  amt numeric(10, 2);
  g text := upper(btrim(coalesce(p_gstin, '')));
  first_method text;
  i int;
begin
  if not public.is_admin() then
    raise exception 'Only staff who take orders can use the till.' using errcode = '42501';
  end if;
  if p_key is not null and btrim(p_key) <> '' then
    select o.id, o.order_number, coalesce(o.counter_change, 0) into o_id, o_no, amt
      from public.orders o where o.counter_key = p_key;
    if found then
      return query select o_id, o_no, amt;
      return;
    end if;
  end if;

  select * into s from public.store_settings st where st.id = 1;
  if s.counter_drawer then
    select cs.id into sess from public.counter_sessions cs where cs.closed_at is null;
    if sess is null then
      raise exception 'Open the cash drawer first (Cash drawer › Open), then ring up the sale.' using errcode = '22023';
    end if;
  end if;
  if p_customer is not null and not exists (select 1 from public.profiles where id = p_customer) then
    raise exception 'That customer no longer exists.';
  end if;
  if g <> '' and g !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    raise exception 'That GSTIN doesn''t look right: it''s 15 characters, like 27ABCDE1234F1Z5.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one item.';
  end if;
  if jsonb_array_length(p_lines) > 100 then
    raise exception 'Too many lines in one sale.';
  end if;

  for ln in select * from jsonb_array_elements(p_lines) loop
    n := coalesce((ln ->> 'qty')::int, 0);
    if n < 1 or n > 999 then
      raise exception 'Quantities must be between 1 and 999.';
    end if;
    select pv.id, pv.label, pv.sku, pv.price, pv.stock_qty, pv.track_stock, p.name, p.price_change,
           (select vc.cost from public.variant_costs vc where vc.variant_id = pv.id) as cost
      into v
      from public.product_variants pv join public.products p on p.id = pv.product_id
     where pv.id = (ln ->> 'variant')::uuid
       for update of pv;
    if v.id is null then
      raise exception 'A product in this sale no longer exists.';
    end if;
    price := round(coalesce(nullif(ln ->> 'price', '')::numeric, v.price), 2);
    if price is null or price <= 0 then
      raise exception '% has no price. Type one for this sale.', v.name;
    end if;
    if coalesce(v.price, 0) > 0 and price <> v.price then
      if not (s.counter_price_change or v.price_change) and not (s.counter_discounts and price < v.price) then
        raise exception 'The price of % can''t be changed at the counter (switch on "Price change allowed" on the product, or Settings › Counter).', v.name using errcode = '22023';
      end if;
      if price < v.price and not (s.counter_price_change or v.price_change)
         and (v.price - price) * 100 / v.price > s.counter_max_discount + 0.005 then
        raise exception 'The discount on % is more than the % allowed at the counter.', v.name, s.counter_max_discount || '%' using errcode = '22023';
      end if;
    end if;
    if v.track_stock and v.stock_qty < n and not s.counter_negative_stock then
      raise exception 'Only % of % in stock.', v.stock_qty, v.name;
    end if;
    sub := sub + price * n;
    lines := lines || jsonb_build_object(
      'variant_id', v.id, 'name', v.name, 'label', case when v.label = 'Default' then '' else v.label end,
      'sku', v.sku, 'price', price, 'list', nullif(v.price, 0), 'qty', n, 'track', v.track_stock, 'cost', v.cost);
  end loop;

  if jsonb_typeof(p_payments) <> 'array' or jsonb_array_length(p_payments) = 0 then
    raise exception 'Add how the customer paid.';
  end if;
  if jsonb_array_length(p_payments) > 12 then
    raise exception 'A sale can be split twelve ways at most.';
  end if;
  allowed := case when coalesce(array_length(s.counter_methods, 1), 0) > 0 then s.counter_methods else s.payment_methods end;
  for pay in select * from jsonb_array_elements(p_payments) loop
    amt := round(coalesce(nullif(pay ->> 'amount', '')::numeric, 0), 2);
    if coalesce(btrim(pay ->> 'method'), '') = '' or amt <= 0 then
      raise exception 'Each payment needs a way of paying and an amount.';
    end if;
    if lower(btrim(pay ->> 'method')) = 'on account' then
      owe := owe + amt;
      continue;
    end if;
    if not exists (select 1 from unnest(allowed) a where lower(a) = lower(btrim(pay ->> 'method'))) then
      raise exception '"%" isn''t one of the till''s ways to pay.', btrim(pay ->> 'method') using errcode = '22023';
    end if;
    paid_sum := paid_sum + amt;
    if lower(btrim(pay ->> 'method')) = lower(s.counter_cash_method) then
      cash_sum := cash_sum + amt;
    end if;
  end loop;
  if owe > 0 then
    if not s.counter_credit then
      raise exception 'Sales on account are off (Settings › Counter).' using errcode = '22023';
    end if;
    if p_customer is null then
      raise exception 'Pick the customer''s account to put a sale on account.' using errcode = '22023';
    end if;
    select coalesce(p.credit_limit, s.counter_credit_limit) into lim from public.profiles p where p.id = p_customer;
    if lim is not null and public.customer_balance(p_customer) + owe > lim + 0.005 then
      raise exception 'That takes them over their credit limit of % (they owe % already).',
        to_char(lim, 'FM999999990.00'), to_char(public.customer_balance(p_customer), 'FM999999990.00') using errcode = '22023';
    end if;
  end if;

  insert into public.orders (
    profile_id, contact_name, contact_email, contact_phone,
    address_line1, address_line2, address_landmark, address_city, address_state, address_pincode,
    subtotal, shipping, tax, total, notes, gst_rate, gst_inclusive,
    channel, counter_key, counter_session, counter_on_account, counter_cashier)
  values (
    p_customer,
    coalesce(nullif(btrim(p_contact ->> 'name'), ''), s.counter_walkin_name),
    '',
    left(coalesce(btrim(p_contact ->> 'phone'), ''), 20),
    '', '', '', '', coalesce(s.store_state, ''), '',
    sub, 0, 0, sub, left(coalesce(p_notes, ''), 1000), coalesce(s.gst_rate, 0), coalesce(s.gst_inclusive, true),
    'counter', nullif(btrim(coalesce(p_key, '')), ''), sess, owe > 0, (select auth.uid()))
  returning id, orders.order_number into o_id, o_no;

  update public.order_events set note = 'Sold at the counter', actor_id = (select auth.uid())
   where order_events.order_id = o_id and status = 'pending';

  perform set_config('babajee.stock_reason', 'sale', true);
  perform set_config('babajee.order_id', o_id::text, true);
  for ln in select * from jsonb_array_elements(lines) loop
    insert into public.order_items (order_id, variant_id, product_name, variant_label, sku, unit_price, quantity, list_price)
    values (o_id, (ln ->> 'variant_id')::uuid, ln ->> 'name', ln ->> 'label', ln ->> 'sku', (ln ->> 'price')::numeric, (ln ->> 'qty')::int,
            nullif(ln ->> 'list', '')::numeric)
    returning id into oi_id;
    if ln ->> 'cost' is not null then
      insert into public.order_item_costs (order_item_id, unit_cost) values (oi_id, (ln ->> 'cost')::numeric);
    end if;
    if (ln ->> 'track')::boolean then
      update public.product_variants set stock_qty = stock_qty - (ln ->> 'qty')::int where id = (ln ->> 'variant_id')::uuid;
    end if;
  end loop;
  perform set_config('babajee.stock_reason', '', true);
  perform set_config('babajee.order_id', '', true);

  perform public.order_retax(o_id);
  if g <> '' then
    update public.orders set buyer_gstin = g where id = o_id;
  end if;
  select o.total into tot from public.orders o where o.id = o_id;

  if paid_sum + owe < tot - 0.005 then
    raise exception 'The payments are % short of the total of %.', to_char(tot - paid_sum - owe, 'FM999999990.00'), to_char(tot, 'FM999999990.00') using errcode = '22023';
  end if;
  over := round(paid_sum + owe - tot, 2);
  if over > 0 and owe > 0 then
    raise exception 'Put only what''s still owed on account: % here is over the total.', to_char(over, 'FM999999990.00') using errcode = '22023';
  end if;
  if over > 0 and cash_sum < over then
    raise exception 'Only cash can be paid over the total (for change). Lower the other payments to the amount due.' using errcode = '22023';
  end if;

  left_over := over;
  for i in reverse jsonb_array_length(p_payments) - 1 .. 0 loop
    pay := p_payments -> i;
    continue when lower(btrim(pay ->> 'method')) = 'on account';
    amt := round((pay ->> 'amount')::numeric, 2);
    if left_over > 0 and lower(btrim(pay ->> 'method')) = lower(s.counter_cash_method) then
      if amt <= left_over then
        left_over := left_over - amt;
        amt := 0;
      else
        amt := amt - left_over;
        left_over := 0;
      end if;
    end if;
    if amt > 0 then
      pays := jsonb_build_array(jsonb_build_object('method', btrim(pay ->> 'method'), 'amount', amt, 'reference', left(coalesce(btrim(pay ->> 'reference'), ''), 80))) || pays;
    end if;
  end loop;
  first_method := coalesce(pays -> 0 ->> 'method', 'On account');

  perform set_config('babajee.pay_method', first_method, true);
  perform set_config('babajee.event_note',
    case when owe > 0 then 'Sold at the counter on account: ' || to_char(owe, 'FM999999990.00') || ' owed'
         else 'Sold at the counter: paid and handed over' end, true);
  update public.orders
     set status = 'delivered',
         counter_tendered = case when cash_sum > 0 then cash_sum end,
         counter_change = over
   where id = o_id;
  perform set_config('babajee.event_note', '', true);
  perform set_config('babajee.pay_method', '', true);

  delete from public.payments where payments.order_id = o_id;
  for pay in select * from jsonb_array_elements(pays) loop
    insert into public.payments (order_id, provider, method, reference, amount, status, received_on, recorded_by, note)
    values (o_id, 'manual', pay ->> 'method', pay ->> 'reference', (pay ->> 'amount')::numeric, 'captured',
            (now() at time zone 'Asia/Kolkata')::date, (select auth.uid()),
            case when over > 0 and lower(pay ->> 'method') = lower(s.counter_cash_method)
                 then 'Counter: tendered ' || to_char(cash_sum, 'FM999999990.00') || ', change ' || to_char(over, 'FM999999990.00')
                 else 'Counter sale' end);
  end loop;

  return query select o_id, o_no, over;
end;
$$;
revoke all on function public.counter_sale(jsonb, jsonb, uuid, jsonb, text, text, text) from public, anon;
grant execute on function public.counter_sale(jsonb, jsonb, uuid, jsonb, text, text, text) to authenticated;
