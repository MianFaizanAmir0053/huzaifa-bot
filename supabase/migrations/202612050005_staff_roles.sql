-- Owner and staff. Until now everyone in admin_users could do everything. Now each member has a role: the owner
-- (everything) or staff (product photos and orders). The database enforces it, not only the admin's screens:
-- app_private.is_catalog_admin(), which every admin policy and function checks, now means "the owner", so all of
-- them become owner-only, and the few things staff may do are opened below.
-- Staff move orders on through the functions below (they can't edit orders directly), so the order history still
-- names who did each step.
-- Safe to run once in the SQL Editor, after 202612050004_order_packing_history.sql.

-- ---- Roles ------------------------------------------------------------------------------------------------------

-- Everyone already in the admin is an owner. Members added later are staff unless a role is given.
alter table public.admin_users
  add column if not exists role text not null default 'owner' check (role in ('owner', 'staff'));
alter table public.admin_users alter column role set default 'staff';

-- The owner: everything in the admin.
create or replace function app_private.is_catalog_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid()) and role = 'owner'
  );
$$;

-- The owner or staff: anyone allowed into the admin.
create or replace function app_private.is_team_member()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke execute on function app_private.is_team_member() from public, anon;
grant execute on function app_private.is_team_member() to authenticated;

-- ---- What staff can see and change ------------------------------------------------------------------------------

-- Products: staff see them and manage their photos. Names, prices, sizes and stock stay with the owner.
drop policy if exists "staff reads products" on public.products;
create policy "staff reads products" on public.products
for select to authenticated using ((select app_private.is_team_member()));

drop policy if exists "staff reads variants" on public.product_variants;
create policy "staff reads variants" on public.product_variants
for select to authenticated using ((select app_private.is_team_member()));

drop policy if exists "staff manages product images" on public.product_images;
create policy "staff manages product images" on public.product_images
for all to authenticated
using ((select app_private.is_team_member()))
with check ((select app_private.is_team_member()));

-- Orders: staff see them and their history; they change them only through the functions below.
drop policy if exists "staff reads orders" on public.orders;
create policy "staff reads orders" on public.orders
for select to authenticated using ((select app_private.is_team_member()));

drop policy if exists "staff reads order items" on public.order_items;
create policy "staff reads order items" on public.order_items
for select to authenticated using ((select app_private.is_team_member()));

drop policy if exists "staff reads order history" on public.order_events;
create policy "staff reads order history" on public.order_events
for select to authenticated using ((select app_private.is_team_member()));

-- WhatsApp customers who placed an order (name, number, language for order updates). Chats stay with the owner.
drop policy if exists "staff reads customers who ordered" on public.contacts;
create policy "staff reads customers who ordered" on public.contacts
for select to authenticated
using ((select app_private.is_team_member()) and exists (select 1 from public.orders o where o.contact_id = contacts.id));

-- ---- Order steps for the owner and staff ------------------------------------------------------------------------
-- These run with the table owner's rights (staff can't update orders or stock directly) and check the caller
-- themselves. The order history still records the caller: it reads who is signed in, not whose rights run.

-- Accept a placed order. Takes the stock for every line, or nothing if any line is short.
create or replace function public.confirm_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
  v_item record;
begin
  if not (select app_private.is_team_member()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select o.status into v_status from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if v_status <> 'placed' then
    raise exception 'order_not_placed' using errcode = 'P0001';
  end if;

  for v_item in
    select i.product_id, i.product_name, i.size_label, i.normalized_size, i.quantity
    from public.order_items i
    where i.order_id = p_order_id
    order by i.line_number
  loop
    update public.product_variants v
    set stock_qty = v.stock_qty - v_item.quantity
    where v.product_id = v_item.product_id and v.normalized_size = v_item.normalized_size and v.stock_qty >= v_item.quantity;
    if not found then
      raise exception 'insufficient_stock: % (%)', v_item.product_name, v_item.size_label using errcode = 'P0001';
    end if;
  end loop;

  update public.orders o set status = 'confirmed', confirmed_at = now() where o.id = p_order_id;
end;
$$;

revoke execute on function public.confirm_order(uuid) from public, anon;
grant execute on function public.confirm_order(uuid) to authenticated;

-- Move a confirmed order on: confirmed -> packed -> shipped -> delivered. Packing can be skipped.
create or replace function public.advance_order(p_order_id uuid, p_status public.order_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not (select app_private.is_team_member()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select o.status into v_status from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if p_status = 'packed' and v_status = 'confirmed' then
    update public.orders o set status = 'packed', packed_at = now() where o.id = p_order_id;
  elsif p_status = 'shipped' and v_status in ('confirmed', 'packed') then
    update public.orders o set status = 'shipped', shipped_at = now() where o.id = p_order_id;
  elsif p_status = 'delivered' and v_status in ('confirmed', 'packed', 'shipped') then
    update public.orders o set status = 'delivered', delivered_at = now(), shipped_at = coalesce(o.shipped_at, now()) where o.id = p_order_id;
  else
    raise exception 'invalid_transition: % -> %', v_status, p_status using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.advance_order(uuid, public.order_status) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status) to authenticated;

-- Cancel an order that isn't delivered. Stock taken at confirmation is given back.
create or replace function public.cancel_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not (select app_private.is_team_member()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select o.status into v_status from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if v_status in ('delivered', 'cancelled') then
    raise exception 'order_not_cancellable' using errcode = 'P0001';
  end if;

  if v_status in ('confirmed', 'packed', 'shipped') then
    update public.product_variants v
    set stock_qty = v.stock_qty + i.quantity
    from public.order_items i
    where i.order_id = p_order_id and v.product_id = i.product_id and v.normalized_size = i.normalized_size;
  end if;

  update public.orders o
  set status = 'cancelled', cancelled_at = now(), cancel_reason = nullif(left(trim(coalesce(p_reason, '')), 300), '')
  where o.id = p_order_id;
end;
$$;

revoke execute on function public.cancel_order(uuid, text) from public, anon;
grant execute on function public.cancel_order(uuid, text) to authenticated;

-- The order's internal note. Empty clears it. False when there's no such order.
create or replace function public.set_order_note(p_order_id uuid, p_note text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select app_private.is_team_member()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.orders o set internal_note = nullif(btrim(left(btrim(coalesce(p_note, '')), 2000)), '') where o.id = p_order_id;
  return found;
end;
$$;

revoke execute on function public.set_order_note(uuid, text) from public, anon;
grant execute on function public.set_order_note(uuid, text) to authenticated;

-- The courier's tracking number. Empty removes it. False when there's no such order.
create or replace function public.set_order_tracking(p_order_id uuid, p_tracking text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select app_private.is_team_member()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.orders o
  set tracking_number = nullif(btrim(left(btrim(regexp_replace(coalesce(p_tracking, ''), '[[:space:]]+', ' ', 'g')), 100)), '')
  where o.id = p_order_id;
  return found;
end;
$$;

revoke execute on function public.set_order_tracking(uuid, text) from public, anon;
grant execute on function public.set_order_tracking(uuid, text) to authenticated;

-- Notes in the history whether the customer was told about a step on WhatsApp.
create or replace function public.record_order_notice(p_order_id uuid, p_update text, p_sent boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
begin
  if not (select app_private.is_team_member()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_update is null or p_update !~ '^[a-z_]{1,40}$' then
    raise exception 'bad_update' using errcode = '22023';
  end if;
  insert into public.order_events (order_id, kind, actor, actor_id, actor_email, detail)
  values (p_order_id, 'customer_told', 'admin', (v_claims ->> 'sub')::uuid, left(v_claims ->> 'email', 320),
          jsonb_strip_nulls(jsonb_build_object('update', p_update, 'sent', coalesce(p_sent, false), 'error', left(p_error, 200))));
end;
$$;

revoke execute on function public.record_order_notice(uuid, text, boolean, text) from public, anon;
grant execute on function public.record_order_notice(uuid, text, boolean, text) to authenticated;
