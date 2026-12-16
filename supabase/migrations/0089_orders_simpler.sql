-- 0089: orders and the till, fewer dead ends.
--
-- 1. admin_set_tracking(): fix or add the courier and tracking number of an
--    order that is already shipped. Until now the only way was to move it
--    back to Packed (which deletes the courier) and ship it again. It only
--    touches the shipment row; the status stays, no email is sent, and the
--    timeline gets a "tracking" line saying what it was.
-- 2. admin_create_pickup_order(): a phone or WhatsApp order the customer
--    collects from the shop needs no delivery address. admin_create_order()
--    still insists on one (unchanged, for the code on main); this wraps it
--    and stores "Collect from the shop" in the shop's own state (the place of
--    supply), with no delivery charge. Always unpaid: the caller then marks
--    it paid with how it was paid (admin_mark_paid, 0056).
-- 3. Card is a way to pay out of the box. payment_methods defaulted to UPI,
--    Bank transfer, Cash (0056), so the till had no Card. New shops get Card
--    too; a shop whose list is still exactly the old default gets Card added.
--    A list the shop changed is left alone.

-- ---------------------------------------------------------------- 1. tracking
create or replace function public.admin_set_tracking(p_order uuid, p_carrier text default null, p_tracking text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  sh record;
  c text := nullif(trim(coalesce(p_carrier, '')), '');
  t text := nullif(trim(coalesce(p_tracking, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Only an admin can do this.' using errcode = '42501';
  end if;
  select id, status into o from public.orders where id = p_order for update;
  if o.id is null then
    raise exception 'Order not found.';
  end if;
  if o.status <> 'shipped' then
    raise exception 'Only a shipped order''s tracking can be changed here. Ship it first.';
  end if;
  if c is null and t is null then
    raise exception 'Type the courier or the tracking number.';
  end if;
  if length(coalesce(c, '')) > 80 or length(coalesce(t, '')) > 80 then
    raise exception 'Courier and tracking number can be up to 80 characters.';
  end if;
  select * into sh from public.shipments where order_id = p_order order by created_at limit 1;
  if sh.id is null then
    insert into public.shipments (order_id, carrier, tracking_number, shipped_at) values (p_order, c, t, now());
  else
    if sh.carrier is not distinct from c and sh.tracking_number is not distinct from t then
      return;
    end if;
    update public.shipments set carrier = c, tracking_number = t where id = sh.id;
  end if;
  insert into public.order_events (order_id, status, note, actor_id)
  values (
    p_order, 'tracking',
    concat_ws(' ', coalesce(c, 'No courier'), coalesce(t, '(no tracking number)'))
      || case when sh.id is not null and (sh.carrier is not null or sh.tracking_number is not null)
              then ' · was ' || concat_ws(' ', coalesce(sh.carrier, 'no courier'), coalesce(sh.tracking_number, '(no tracking number)'))
              else '' end,
    (select auth.uid()));
end;
$$;
revoke all on function public.admin_set_tracking(uuid, text, text) from public, anon;
grant execute on function public.admin_set_tracking(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- 2. pickup orders
create or replace function public.admin_create_pickup_order(
  p_customer uuid,
  p_contact jsonb,
  p_lines jsonb,
  p_notes text default '',
  p_gstin text default '')
returns table (order_id uuid, order_number text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  st text;
  pin text;
  r record;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can create an order.' using errcode = '42501';
  end if;
  select nullif(trim(store_state), ''), coalesce(substring(store_address from '[1-9][0-9]{5}'), '')
    into st, pin
    from public.store_settings where id = 1;
  if st is null then
    raise exception 'Set the shop''s state in Settings first: it''s the place of supply for an order collected from the shop.';
  end if;
  -- admin_create_order() wants a full address; this one is replaced right after
  select * into r from public.admin_create_order(
    p_customer, p_contact,
    jsonb_build_object('line1', 'Collect from the shop', 'line2', '', 'landmark', '', 'city', 'Shop', 'state', st, 'pincode', coalesce(nullif(pin, ''), '000000')),
    p_lines, 0, coalesce(p_notes, ''), false);
  update public.orders
     set address_line1 = 'Collect from the shop', address_line2 = '', address_landmark = '',
         address_city = '', address_state = st, address_pincode = pin,
         address_latitude = null, address_longitude = null
   where id = r.order_id;
  if coalesce(trim(p_gstin), '') <> '' then
    perform public.admin_set_buyer_gstin(r.order_id, p_gstin);
  end if;
  return query select r.order_id, r.order_number;
end;
$$;
revoke all on function public.admin_create_pickup_order(uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.admin_create_pickup_order(uuid, jsonb, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------- 3. Card
alter table public.store_settings alter column payment_methods set default array['UPI', 'Card', 'Bank transfer', 'Cash'];
update public.store_settings
   set payment_methods = array['UPI', 'Card', 'Bank transfer', 'Cash']
 where payment_methods = array['UPI', 'Bank transfer', 'Cash'];
