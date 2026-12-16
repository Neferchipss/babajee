-- 0100: whether the shop added a customer, so their page can say up front
-- that the email can't be changed there.
--
-- admin_update_customer_contact (0090) refuses a new email for someone who
-- signs in with their own (they change it from their account). The page only
-- learnt that after Save. This tells it before: true for a customer the shop
-- typed in (admin_add_customer marks them added_by_admin), false for one who
-- signed up. Admins only; null for anyone else or an unknown id.
-- Nothing existing changes.

create or replace function public.admin_customer_shop_added(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(u.raw_app_meta_data ->> 'added_by_admin', '') = 'true'
    from auth.users u
   where u.id = p_customer and public.is_admin();
$$;
revoke all on function public.admin_customer_shop_added(uuid) from public, anon;
grant execute on function public.admin_customer_shop_added(uuid) to authenticated;
