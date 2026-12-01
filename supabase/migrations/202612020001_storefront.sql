-- The online store. Website orders live in the same orders table as WhatsApp orders, so the owner confirms, ships
-- and cancels them in one place; they just have no chat attached. Products gain a "was" price, a featured flag and
-- a style group (products in one group are the same design in different colours). Storefront visits are counted in
-- store_events, and store_analytics / store_customers answer the admin's numbers in one round trip each.
-- Safe to run once in the SQL Editor, after every earlier migration.

-- ---- Products ---------------------------------------------------------------------------------------------------

alter table public.products
  -- Price before the discount, shown struck through. Only meaningful when higher than price_pkr.
  add column if not exists compare_at_price_pkr integer check (compare_at_price_pkr is null or compare_at_price_pkr > 0),
  add column if not exists featured boolean not null default false,
  -- Same design, other colour: products sharing a group link to each other in the store.
  add column if not exists style_group text check (style_group is null or length(style_group) between 1 and 64);

create index if not exists products_style_group_idx on public.products (style_group) where style_group is not null;
create index if not exists products_status_created_idx on public.products (status, created_at desc);

-- ---- Orders -----------------------------------------------------------------------------------------------------

alter table public.orders
  alter column conversation_id drop not null,
  alter column contact_id drop not null,
  add column if not exists channel text not null default 'whatsapp' check (channel in ('whatsapp', 'web')),
  add column if not exists email text check (email is null or length(email) between 3 and 320),
  add column if not exists payment_method text check (payment_method is null or payment_method in ('cod', 'bank_transfer')),
  -- The customer's private link to their order.
  add column if not exists access_token uuid not null default gen_random_uuid(),
  -- One per checkout attempt, so a double click or a retried request can't place the order twice.
  add column if not exists client_token uuid,
  -- Salted hash of the caller's address; only used to slow down fake orders.
  add column if not exists client_hash text check (client_hash is null or length(client_hash) <= 128);

-- A WhatsApp order always belongs to a chat.
alter table public.orders drop constraint if exists orders_channel_chat_check;
alter table public.orders add constraint orders_channel_chat_check
  check (channel = 'web' or (conversation_id is not null and contact_id is not null));

create unique index if not exists orders_access_token_idx on public.orders (access_token);
create unique index if not exists orders_client_token_idx on public.orders (client_token) where client_token is not null;
create index if not exists orders_phone_idx on public.orders (phone) where phone is not null;
create index if not exists orders_placed_at_idx on public.orders (placed_at desc) where placed_at is not null;
create index if not exists orders_client_hash_idx on public.orders (client_hash, placed_at desc) where client_hash is not null;

-- Website checkout (service role only): checks and prices every line from the catalog, then places the order.
-- p_items: [{"product_id": "<uuid>", "size": "M", "quantity": 1}, ...], one entry per product and size.
-- Nothing is taken from the caller's prices; p_expected_items_total_pkr only proves the customer saw this total.
create or replace function public.place_web_order(
  p_items jsonb,
  p_customer_name text,
  p_phone text,
  p_email text,
  p_address text,
  p_city text,
  p_customer_note text,
  p_payment_method text,
  p_delivery_fee_pkr integer,
  p_free_delivery_from_pkr integer,
  p_expected_items_total_pkr integer,
  p_client_token uuid,
  p_client_hash text
)
returns table (order_number integer, access_token uuid, items_total_pkr integer, delivery_fee_pkr integer, duplicate boolean)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_order public.orders%rowtype;
  v_requested integer;
  v_saved integer;
  v_total integer;
  v_fee integer;
  v_short text;
begin
  if p_client_token is null then
    raise exception 'client_token_missing' using errcode = '22023';
  end if;
  -- One checkout per phone at a time: makes the duplicate and rate checks below reliable.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('web-order:' || coalesce(p_phone, ''), 0));

  select * into v_order from public.orders o where o.client_token = p_client_token;
  if found then
    return query select v_order.order_number, v_order.access_token, v_order.items_total_pkr, v_order.delivery_fee_pkr, true;
    return;
  end if;

  if (select count(*) from public.orders o where o.channel = 'web' and o.phone = p_phone and o.placed_at > now() - interval '1 hour') >= 5
    or (p_client_hash is not null
        and (select count(*) from public.orders o where o.client_hash = p_client_hash and o.placed_at > now() - interval '1 hour') >= 15) then
    raise exception 'too_many_orders' using errcode = 'P0001';
  end if;

  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' then
    raise exception 'items_not_array' using errcode = '22023';
  end if;
  v_requested := jsonb_array_length(p_items);
  if v_requested < 1 or v_requested > 20 then
    raise exception 'bad_item_count' using errcode = '22023';
  end if;

  insert into public.orders (channel, status, customer_name, phone, email, address, city, customer_note, payment_method, client_token, client_hash, placed_at)
  values ('web', 'placed', nullif(trim(p_customer_name), ''), nullif(trim(p_phone), ''), nullif(trim(p_email), ''), nullif(trim(p_address), ''),
          nullif(trim(p_city), ''), nullif(trim(p_customer_note), ''), p_payment_method, p_client_token, p_client_hash, now())
  returning * into v_order;
  if v_order.customer_name is null or v_order.phone is null or v_order.address is null or v_order.city is null then
    raise exception 'details_missing' using errcode = 'P0001';
  end if;

  insert into public.order_items (order_id, product_id, product_name, sku, size_label, normalized_size, quantity, unit_price_pkr, line_number)
  select v_order.id, p.id, p.name, p.sku, v.size_label, v.normalized_size, (e.value ->> 'quantity')::integer, p.price_pkr, e.line::integer
  from jsonb_array_elements(p_items) with ordinality as e(value, line)
  join public.products p on p.id = (e.value ->> 'product_id')::uuid and p.status = 'active'
  join public.product_variants v on v.product_id = p.id and lower(v.normalized_size) = lower(e.value ->> 'size');
  get diagnostics v_saved = row_count;
  if v_saved <> v_requested then
    raise exception 'unknown_product_or_size' using errcode = 'P0001';
  end if;

  select string_agg(i.product_name || ' (' || i.size_label || ')', ', ' order by i.line_number) into v_short
  from public.order_items i
  join public.product_variants v on v.product_id = i.product_id and v.normalized_size = i.normalized_size
  where i.order_id = v_order.id and v.stock_qty < i.quantity;
  if v_short is not null then
    raise exception 'out_of_stock: %', v_short using errcode = 'P0001';
  end if;

  select sum(i.quantity * i.unit_price_pkr)::integer into v_total from public.order_items i where i.order_id = v_order.id;
  if v_total is distinct from p_expected_items_total_pkr then
    raise exception 'price_changed' using errcode = 'P0001';
  end if;
  v_fee := case when p_free_delivery_from_pkr is not null and v_total >= p_free_delivery_from_pkr then 0 else p_delivery_fee_pkr end;

  update public.orders o set items_total_pkr = v_total, delivery_fee_pkr = v_fee where o.id = v_order.id;
  return query select v_order.order_number, v_order.access_token, v_total, v_fee, false;
end;
$$;

revoke execute on function public.place_web_order(jsonb, text, text, text, text, text, text, text, integer, integer, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.place_web_order(jsonb, text, text, text, text, text, text, text, integer, integer, integer, uuid, text) to service_role;

-- ---- Stock ------------------------------------------------------------------------------------------------------

-- Admin: change one size's stock by a difference, so an order confirmed meanwhile isn't overwritten.
create or replace function public.adjust_variant_stock(p_variant_id uuid, p_delta integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_stock integer;
begin
  if not (select app_private.is_catalog_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.product_variants v
  set stock_qty = least(999999, greatest(0, v.stock_qty + p_delta))
  where v.id = p_variant_id
  returning v.stock_qty into v_stock;
  if not found then
    raise exception 'variant_not_found' using errcode = 'P0002';
  end if;
  return v_stock;
end;
$$;

revoke execute on function public.adjust_variant_stock(uuid, integer) from public, anon;
grant execute on function public.adjust_variant_stock(uuid, integer) to authenticated;

-- ---- Storefront events ------------------------------------------------------------------------------------------

-- What visitors do in the store, for the conversion funnel. A random session id, no personal data.
create table if not exists public.store_events (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  type text not null check (type in ('visit', 'view_product', 'add_to_cart', 'begin_checkout', 'purchase')),
  product_id uuid references public.products(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists store_events_created_idx on public.store_events (created_at desc, type);
create index if not exists store_events_product_id_idx on public.store_events (product_id) where product_id is not null;
create index if not exists store_events_session_idx on public.store_events (session_id, created_at desc);

alter table public.store_events enable row level security;
revoke all on public.store_events from anon, authenticated;
grant select on public.store_events to authenticated;
grant select, insert, delete on public.store_events to service_role;

drop policy if exists "admin reads store events" on public.store_events;
create policy "admin reads store events" on public.store_events
for select to authenticated using ((select app_private.is_catalog_admin()));

-- ---- Analytics --------------------------------------------------------------------------------------------------

-- Admin: every number on the analytics page for [p_from, p_to), days in Pakistan time. "Sales" are the items of
-- orders that were placed and not cancelled, without delivery charges.
create or replace function public.store_analytics(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not (select app_private.is_catalog_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_to <= p_from or p_to - p_from > interval '800 days' then
    raise exception 'bad_range' using errcode = '22023';
  end if;

  with placed as materialized (
    select o.id, o.status, o.channel, o.phone, o.city, o.items_total_pkr, o.delivery_fee_pkr, o.placed_at,
           (o.placed_at at time zone 'Asia/Karachi')::date as day
    from public.orders o
    where o.placed_at >= p_from and o.placed_at < p_to and o.status <> 'draft'
  ),
  sold as materialized (select * from placed where status <> 'cancelled'),
  lines as materialized (
    select i.product_id, i.product_name, i.sku, i.size_label, i.quantity, i.quantity * i.unit_price_pkr as amount, s.id as order_id
    from sold s join public.order_items i on i.order_id = s.id
  ),
  events as materialized (
    select e.session_id, e.type, e.product_id, (e.created_at at time zone 'Asia/Karachi')::date as day
    from public.store_events e
    where e.created_at >= p_from and e.created_at < p_to
  ),
  days as (
    select d::date as day
    from generate_series(
      (p_from at time zone 'Asia/Karachi')::date::timestamp,
      ((p_to - interval '1 microsecond') at time zone 'Asia/Karachi')::date::timestamp,
      interval '1 day'
    ) d
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'sales', coalesce(sum(s.items_total_pkr), 0),
        'delivery', coalesce(sum(s.delivery_fee_pkr), 0),
        'orders', count(*),
        'units', coalesce((select sum(l.quantity) from lines l), 0),
        'customers', count(distinct s.phone),
        'deliveredSales', coalesce(sum(s.items_total_pkr) filter (where s.status = 'delivered'), 0),
        'webOrders', count(*) filter (where s.channel = 'web'),
        'cancelled', (select count(*) from placed p where p.status = 'cancelled'),
        'visitors', (select count(distinct e.session_id) from events e)
      ) from sold s),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day, 'orders', coalesce(s.orders, 0), 'web', coalesce(s.web, 0), 'whatsapp', coalesce(s.whatsapp, 0), 'visitors', coalesce(v.visitors, 0)
      ) order by d.day), '[]'::jsonb)
      from days d
      left join (
        select day, count(*) as orders,
               sum(items_total_pkr) filter (where channel = 'web') as web,
               sum(items_total_pkr) filter (where channel = 'whatsapp') as whatsapp
        from sold group by day
      ) s on s.day = d.day
      left join (select day, count(distinct session_id) as visitors from events group by day) v on v.day = d.day),
    'statuses', (select coalesce(jsonb_object_agg(x.status, x.n), '{}'::jsonb) from (select status, count(*) as n from placed group by status) x),
    'channels', (
      select coalesce(jsonb_object_agg(x.channel, jsonb_build_object('orders', x.n, 'sales', x.sales)), '{}'::jsonb)
      from (select channel, count(*) as n, sum(items_total_pkr) as sales from sold group by channel) x),
    'topProducts', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.sales desc, x.name), '[]'::jsonb)
      from (
        select (array_agg(l.product_id))[1] as id, max(l.product_name) as name, l.sku, sum(l.quantity) as units, sum(l.amount) as sales
        from lines l group by l.sku order by sum(l.amount) desc, l.sku limit 10) x),
    'categories', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.sales desc), '[]'::jsonb)
      from (
        select coalesce(p.category, 'deleted products') as label, sum(l.quantity) as units, sum(l.amount) as sales
        from lines l left join public.products p on p.id = l.product_id group by 1 order by sum(l.amount) desc limit 8) x),
    'sizes', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.units desc), '[]'::jsonb)
      from (select upper(l.size_label) as label, sum(l.quantity) as units from lines l group by 1 order by sum(l.quantity) desc limit 8) x),
    'cities', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.sales desc), '[]'::jsonb)
      from (
        select initcap(trim(s.city)) as label, count(*) as orders, sum(s.items_total_pkr) as sales
        from sold s where s.city is not null group by 1 order by sum(s.items_total_pkr) desc limit 8) x),
    'funnel', (
      select jsonb_build_object(
        'visit', count(distinct e.session_id),
        'view_product', count(distinct e.session_id) filter (where e.type = 'view_product'),
        'add_to_cart', count(distinct e.session_id) filter (where e.type = 'add_to_cart'),
        'begin_checkout', count(distinct e.session_id) filter (where e.type = 'begin_checkout'),
        'purchase', count(distinct e.session_id) filter (where e.type = 'purchase')
      ) from events e),
    'topViewed', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.views desc, x.name), '[]'::jsonb)
      from (
        select p.id, p.name, p.sku, count(*) as views, count(distinct e.session_id) as visitors
        from events e join public.products p on p.id = e.product_id
        where e.type = 'view_product' group by p.id, p.name, p.sku order by count(*) desc limit 8) x),
    'inventory', (
      select jsonb_build_object(
        'units', coalesce(sum(v.stock_qty), 0),
        'value', coalesce(sum(v.stock_qty::bigint * p.price_pkr), 0),
        'lowSizes', count(*) filter (where v.stock_qty between 1 and 2),
        'outSizes', count(*) filter (where v.stock_qty = 0)
      ) from public.product_variants v join public.products p on p.id = v.product_id where p.status = 'active')
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.store_analytics(timestamptz, timestamptz) from public, anon;
grant execute on function public.store_analytics(timestamptz, timestamptz) to authenticated;

-- Admin: customers, one per phone number, from their orders.
create or replace function public.store_customers(p_search text, p_limit integer, p_offset integer)
returns table (phone text, name text, email text, city text, orders bigint, spent_pkr bigint, cancelled bigint, first_order_at timestamptz, last_order_at timestamptz, total_count bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_search text := nullif(trim(p_search), '');
begin
  if not (select app_private.is_catalog_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  with people as (
    select o.phone as phone,
           (array_agg(o.customer_name order by o.placed_at desc) filter (where o.customer_name is not null))[1] as name,
           (array_agg(o.email order by o.placed_at desc) filter (where o.email is not null))[1] as email,
           (array_agg(o.city order by o.placed_at desc) filter (where o.city is not null))[1] as city,
           count(*) filter (where o.status <> 'cancelled') as orders,
           coalesce(sum(o.items_total_pkr) filter (where o.status <> 'cancelled'), 0)::bigint as spent_pkr,
           count(*) filter (where o.status = 'cancelled') as cancelled,
           min(o.placed_at) as first_order_at,
           max(o.placed_at) as last_order_at
    from public.orders o
    where o.status <> 'draft' and o.phone is not null
    group by o.phone
  )
  select p.phone, p.name, p.email, p.city, p.orders, p.spent_pkr, p.cancelled, p.first_order_at, p.last_order_at, count(*) over ()
  from people p
  where v_search is null
     or strpos(p.phone, regexp_replace(v_search, '^0', '')) > 0
     or strpos(lower(coalesce(p.name, '')), lower(v_search)) > 0
     or strpos(lower(coalesce(p.city, '')), lower(v_search)) > 0
  order by p.last_order_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 1000)) offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke execute on function public.store_customers(text, integer, integer) from public, anon;
grant execute on function public.store_customers(text, integer, integer) to authenticated;
