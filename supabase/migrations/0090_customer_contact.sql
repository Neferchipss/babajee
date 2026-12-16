-- 0090: the shop edits a customer's phone, email and addresses.
--
-- 1. admin_update_customer_contact(customer, {phone?, email?}): a new phone
--    or email, with the same rules as adding a customer (0027): a phone
--    another customer has (its last 10 digits) or an email another account
--    has is refused, saying so. The email is the account's sign-in email, so
--    it is only changed here on accounts the shop typed in (they can't sign
--    in); a customer with their own sign-in changes it from their account.
-- 2. admin_save_customer_address(customer, {id?, label, recipient_name,
--    phone, line1, line2, landmark, city, state, pincode, is_default}): add
--    an address, or change one (with id). The street line is not required:
--    an area, city, state or pin code alone is kept (0027 used to drop the
--    whole address when the street was empty). A pin code, when given, is 6
--    digits. Name and phone default to the customer's. The first address is
--    the default.
-- 3. admin_delete_customer_address(address): takes one away; if it was the
--    default, the newest one left becomes the default.
-- 4. admin_add_customer (0027), same signature: an address given with only
--    an area, city, state or pin code is kept too.
--
-- Nothing existing changes shape. Re-run safe.

-- ---------------------------------------------------------------- 1. phone and email

create or replace function public.admin_update_customer_contact(p_customer uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ph text;
  em text;
  shop_added boolean;
  cur_email text;
  cur_phone text;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select coalesce(u.raw_app_meta_data ->> 'added_by_admin', '') = 'true', lower(coalesce(u.email, '')), coalesce(pr.phone, '')
    into shop_added, cur_email, cur_phone
    from public.profiles pr join auth.users u on u.id = pr.id
   where pr.id = p_customer;
  if not found then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;
  ph := case when p ? 'phone' then left(btrim(coalesce(p ->> 'phone', '')), 32) else cur_phone end;
  em := case when p ? 'email' then lower(btrim(coalesce(p ->> 'email', ''))) else cur_email end;

  if ph <> '' and length(regexp_replace(ph, '\D', '', 'g')) < 10 then
    raise exception 'A phone number needs at least 10 digits.' using errcode = '22023';
  end if;
  if length(regexp_replace(ph, '\D', '', 'g')) >= 10 and exists (
       select 1 from public.profiles x
        where x.id <> p_customer
          and right(regexp_replace(x.phone, '\D', '', 'g'), 10) = right(regexp_replace(ph, '\D', '', 'g'), 10)) then
    raise exception 'Someone with that phone number is already a customer.' using errcode = '23505';
  end if;

  if em is distinct from cur_email then
    if not shop_added then
      raise exception 'This customer signs in with their email, so only they can change it, from their account.' using errcode = '42501';
    end if;
    if em <> '' and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'That email doesn''t look right.' using errcode = '22023';
    end if;
    if em <> '' and exists (select 1 from auth.users u where lower(u.email) = em and u.id <> p_customer) then
      raise exception 'Someone with that email already has an account.' using errcode = '23505';
    end if;
  end if;
  if ph = '' and em = '' then
    raise exception 'Keep a phone number or an email, so you can reach them.' using errcode = '22023';
  end if;

  update public.profiles set phone = ph where id = p_customer and phone is distinct from ph;
  if em is distinct from cur_email then
    update auth.users set email = nullif(em, ''), updated_at = now() where id = p_customer;
  end if;
end;
$$;
revoke all on function public.admin_update_customer_contact(uuid, jsonb) from public, anon;
grant execute on function public.admin_update_customer_contact(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------- 2. add or change an address

create or replace function public.admin_save_customer_address(p_customer uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a_id uuid := nullif(p ->> 'id', '')::uuid;
  nm text;
  ph text;
  l1 text := left(btrim(coalesce(p ->> 'line1', '')), 200);
  l2 text := left(btrim(coalesce(p ->> 'line2', '')), 200);
  lm text := left(btrim(coalesce(p ->> 'landmark', '')), 200);
  ct text := left(btrim(coalesce(p ->> 'city', '')), 80);
  st text := left(btrim(coalesce(p ->> 'state', '')), 80);
  pin text := btrim(coalesce(p ->> 'pincode', ''));
  lab text := coalesce(nullif(btrim(coalesce(p ->> 'label', '')), ''), 'Home');
  first boolean;
  pr record;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select full_name, phone into pr from public.profiles where id = p_customer;
  if not found then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;
  if l1 = '' and l2 = '' and ct = '' and st = '' and pin = '' then
    raise exception 'Type at least a street, area, city or pin code.' using errcode = '22023';
  end if;
  if pin <> '' and pin !~ '^[1-9][0-9]{5}$' then
    raise exception 'A pin code is 6 digits, like 411001.' using errcode = '22023';
  end if;
  if lab not in ('Home', 'Work', 'Other') then
    lab := 'Other';
  end if;
  nm := left(coalesce(nullif(btrim(coalesce(p ->> 'recipient_name', '')), ''), pr.full_name, ''), 120);
  ph := left(coalesce(nullif(btrim(coalesce(p ->> 'phone', '')), ''), pr.phone, ''), 32);

  if a_id is null then
    first := not exists (select 1 from public.addresses where profile_id = p_customer);
    insert into public.addresses (profile_id, label, recipient_name, phone, line1, line2, landmark, city, state, pincode, is_default)
    values (p_customer, lab, nm, ph, l1, l2, lm, ct, st, pin, first or coalesce((p ->> 'is_default')::boolean, false))
    returning id into a_id;
  else
    update public.addresses set
      label = lab, recipient_name = nm, phone = ph, line1 = l1, line2 = l2, landmark = lm, city = ct, state = st, pincode = pin,
      is_default = case when coalesce((p ->> 'is_default')::boolean, false) then true else is_default end
     where id = a_id and profile_id = p_customer;
    if not found then
      raise exception 'That address isn''t this customer''s.' using errcode = 'P0002';
    end if;
  end if;
  return a_id;
end;
$$;
revoke all on function public.admin_save_customer_address(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_customer_address(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------- 3. take an address away

create or replace function public.admin_delete_customer_address(p_address uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
  was_default boolean;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  delete from public.addresses where id = p_address returning profile_id, is_default into who, was_default;
  if who is null then
    raise exception 'Address not found.' using errcode = 'P0002';
  end if;
  if was_default then
    update public.addresses set is_default = true
     where id = (select id from public.addresses where profile_id = who order by created_at desc limit 1);
  end if;
end;
$$;
revoke all on function public.admin_delete_customer_address(uuid) from public, anon;
grant execute on function public.admin_delete_customer_address(uuid) to authenticated;

-- ---------------------------------------------------------------- 4. add a customer: keep any part of the address

create or replace function public.admin_add_customer(p_name text, p_phone text, p_email text, p_address jsonb default null, p_tags text[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text := left(trim(coalesce(p_name, '')), 120);
  ph text := left(trim(coalesce(p_phone, '')), 32);
  em text := nullif(lower(trim(coalesce(p_email, ''))), '');
  uid uuid := gen_random_uuid();
  pin text := coalesce(trim(p_address ->> 'pincode'), '');
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  if nm = '' then
    raise exception 'Give the customer a name.';
  end if;
  if ph = '' and em is null then
    raise exception 'Add a phone number or an email, so you can reach them.';
  end if;
  if em is not null and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email doesn''t look right.';
  end if;
  if em is not null and exists (select 1 from auth.users u where lower(u.email) = em) then
    raise exception 'Someone with that email already has an account.';
  end if;
  -- the same number with or without +91, spaces or dashes: its last 10 digits
  if length(regexp_replace(ph, '\D', '', 'g')) >= 10 and exists (
       select 1 from public.profiles p
        where right(regexp_replace(p.phone, '\D', '', 'g'), 10) = right(regexp_replace(ph, '\D', '', 'g'), 10)) then
    raise exception 'Someone with that phone number is already a customer.';
  end if;
  if pin <> '' and pin !~ '^[1-9][0-9]{5}$' then
    raise exception 'A pin code is 6 digits, like 411001.';
  end if;

  -- no password and no confirmed email: it can't be signed in to, and a
  -- later sign-up with this email takes it over
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, '',
          '{"provider":"email","providers":["email"],"added_by_admin":true}',
          jsonb_build_object('full_name', nm, 'phone', ph), now(), now(), '', '', '', '');
  update public.profiles
     set full_name = nm, phone = ph, age_verified_at = null,
         tags = coalesce((select array_agg(distinct left(trim(t), 40)) from unnest(p_tags) t where trim(t) <> ''), '{}')
   where id = uid;

  -- any part of the address is kept, street or not
  if p_address is not null and (coalesce(trim(p_address ->> 'line1'), '') <> '' or coalesce(trim(p_address ->> 'line2'), '') <> ''
      or coalesce(trim(p_address ->> 'city'), '') <> '' or coalesce(trim(p_address ->> 'state'), '') <> '' or pin <> '') then
    insert into public.addresses (profile_id, recipient_name, phone, line1, line2, landmark, city, state, pincode, is_default)
    values (uid, nm, ph, coalesce(trim(p_address ->> 'line1'), ''), coalesce(trim(p_address ->> 'line2'), ''), coalesce(trim(p_address ->> 'landmark'), ''),
            coalesce(trim(p_address ->> 'city'), ''), coalesce(trim(p_address ->> 'state'), ''), pin, true);
  end if;
  return uid;
end;
$$;
revoke all on function public.admin_add_customer(text, text, text, jsonb, text[]) from public, anon;
grant execute on function public.admin_add_customer(text, text, text, jsonb, text[]) to authenticated;
