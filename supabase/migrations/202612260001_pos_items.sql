-- The shop's till, Candela POS. A small program on the shop PC (tools/candela-sync) reads Candela's database every minute
-- and reports what changed to /api/pos/stock, which calls sync_pos_items. Nothing here writes to Candela.
-- pos_items is an exact copy of what the till last said about each of its items, also those the website doesn't have.
-- sync_pos_items saves a report in that copy, then makes the website's stock and prices agree with it. It changes
-- nothing else: names, photos and sizes stay as they were entered here.
-- Safe to run once in the SQL Editor, after every earlier migration.

-- ---- The till's items -------------------------------------------------------------------------------------------

create table if not exists public.pos_items (
  -- The till's own code, in capitals. A size carries it as variant_sku, a product as sku.
  code text primary key check (length(code) between 1 and 64),
  name text not null default '',
  category text,
  -- As the till has it. Below zero: it sold more than it had on record.
  quantity numeric(12, 3) not null,
  -- The full price, and the price after the discount that runs today.
  retail_price numeric(12, 2),
  discounted_price numeric(12, 2),
  -- What a customer pays: the discounted price, or the full one without a sensible discount. Empty: no usable price.
  customer_price integer generated always as (
    case
      when discounted_price >= 1 and discounted_price < retail_price then round(discounted_price)
      when retail_price >= 1 then round(retail_price)
    end
  ) stored,
  -- When the till was read, so a report held up on its way never replaces a newer one.
  read_at timestamptz not null
);

-- One row: when the shop PC last reported (also with nothing new), and when that last changed something here.
create table if not exists public.pos_sync (
  id boolean primary key default true check (id),
  heard_at timestamptz not null default now(),
  changed_at timestamptz
);

alter table public.pos_items enable row level security;
alter table public.pos_sync enable row level security;
revoke all on public.pos_items, public.pos_sync from anon, authenticated, service_role;
grant select on public.pos_items, public.pos_sync to authenticated;
grant select, insert, update on public.pos_items, public.pos_sync to service_role;

drop policy if exists "admin reads pos items" on public.pos_items;
create policy "admin reads pos items" on public.pos_items
for select to authenticated using ((select app_private.is_catalog_admin()));

drop policy if exists "admin reads pos sync" on public.pos_sync;
create policy "admin reads pos sync" on public.pos_sync
for select to authenticated using ((select app_private.is_catalog_admin()));

-- ---- Which code a size follows ----------------------------------------------------------------------------------

-- A size follows its own code. When no size of a product has one, they follow the product's. `shared`: the till has that
-- one code for several sizes that were entered here, so it can say how many are left in all, but not of which size.
create or replace view public.pos_size_codes
with (security_invoker = true) as
select
  s.variant_id,
  s.product_id,
  s.stock_qty,
  upper(case when s.own_codes > 0 then s.variant_sku else s.sku end) as code,
  s.own_codes = 0 and s.sizes > 1 as shared
from (
  select
    v.id as variant_id,
    v.product_id,
    v.stock_qty,
    v.variant_sku,
    p.sku,
    count(*) over product as sizes,
    -- "Ask us" replaced by real sizes leaves the product's code on one of them: that isn't a code of its own.
    count(*) filter (where upper(v.variant_sku) <> upper(p.sku)) over product as own_codes
  from public.product_variants v
  join public.products p on p.id = v.product_id
  window product as (partition by v.product_id)
) s;

revoke all on public.pos_size_codes from anon, authenticated;
grant select on public.pos_size_codes to authenticated, service_role;

-- ---- What the website could not take over -----------------------------------------------------------------------

-- unmatched: the till's codes that no size on the website follows. Those in stock are named, the best-stocked first.
-- stockDiffers: the till's count isn't what the website shows: one code for several sizes, and only a person can tell
-- which of them was sold or came in.
-- priceDiffers: in stock at the till for another price than the website shows: the sizes of one product differ, or the
-- till has no price.
-- An archived product is in none of them: nobody has to do anything about it.
-- p_limit: how many items each list names at most (null: all of them). The counts are always complete.
create or replace function public.pos_report(p_limit integer default 50)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with followed as (
    select i.code, i.name, i.quantity, i.customer_price, c.product_id, c.variant_id, c.stock_qty, p.price_pkr, p.status
    from public.pos_items i
    left join public.pos_size_codes c on c.code = i.code
    left join public.products p on p.id = c.product_id
  ),
  unmatched as (
    select f.code, f.name, f.quantity as till, f.customer_price as price
    from followed f
    where f.variant_id is null
  ),
  stock_differs as (
    select f.code, f.name, min(f.product_id::text) as "productId", f.quantity as till, sum(f.stock_qty) as website
    from followed f
    where f.status <> 'archived'
    group by f.code, f.name, f.quantity
    having sum(f.stock_qty) <> least(999999, greatest(0, floor(f.quantity)))
  ),
  price_differs as (
    select distinct f.code, f.name, f.product_id as "productId", f.customer_price as till, f.price_pkr as website
    from followed f
    where f.status <> 'archived'
      and f.quantity >= 1
      and f.customer_price is distinct from f.price_pkr
  )
  select jsonb_build_object(
    'items', (select count(*) from public.pos_items),
    'unmatched', jsonb_build_object(
      'count', (select count(*) from unmatched),
      'inStock', (select count(*) from unmatched where till >= 1),
      'items', (select coalesce(jsonb_agg(to_jsonb(u) order by u.till desc, u.code), '[]') from (select * from unmatched where till >= 1 order by till desc, code limit p_limit) u)
    ),
    'stockDiffers', jsonb_build_object(
      'count', (select count(*) from stock_differs),
      'items', (select coalesce(jsonb_agg(to_jsonb(d) order by d.code), '[]') from (select * from stock_differs order by code limit p_limit) d)
    ),
    'priceDiffers', jsonb_build_object(
      'count', (select count(*) from price_differs),
      'items', (select coalesce(jsonb_agg(to_jsonb(d) order by d.code), '[]') from (select * from price_differs order by code limit p_limit) d)
    )
  );
$$;

revoke execute on function public.pos_report(integer) from public, anon;
grant execute on function public.pos_report(integer) to authenticated, service_role;

-- ---- Saving a report --------------------------------------------------------------------------------------------

-- p_items: [{"code", "name", "category", "quantity", "retailPrice", "discountedPrice"}], each code once; an empty list says
-- the shop PC is there and nothing changed. The numbers are the till's own, never differences, so the same report twice
-- changes nothing.
create or replace function public.sync_pos_items(p_read_at timestamptz, p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_saved integer;
  v_stock integer;
  v_prices integer;
begin
  -- One report at a time: two that overlap would write in turns.
  perform pg_advisory_xact_lock(hashtext('sync_pos_items'));

  insert into public.pos_items as saved (code, name, category, quantity, retail_price, discounted_price, read_at)
  select i.code, coalesce(i.name, ''), i.category, i.quantity, i."retailPrice", i."discountedPrice", p_read_at
  from jsonb_to_recordset(p_items) as i(
    code text, name text, category text, quantity numeric, "retailPrice" numeric, "discountedPrice" numeric
  )
  on conflict (code) do update
  set name = excluded.name,
      category = excluded.category,
      quantity = excluded.quantity,
      retail_price = excluded.retail_price,
      discounted_price = excluded.discounted_price,
      read_at = excluded.read_at
  where saved.read_at <= excluded.read_at;
  get diagnostics v_saved = row_count;

  -- The whole copy is applied, not only this report: a product added here later, or a count typed over by hand, follows
  -- the till again at the next report.
  update public.product_variants v
  set stock_qty = t.stock
  from (
    select c.variant_id, least(999999, greatest(0, floor(i.quantity)))::integer as stock
    from public.pos_size_codes c
    join public.pos_items i on i.code = c.code
    -- One code for several sizes: only "none left" is true of each of them.
    where not c.shared or i.quantity < 1
  ) t
  where v.id = t.variant_id and v.stock_qty <> t.stock;
  get diagnostics v_stock = row_count;

  with decided as (
    -- A product has one price here. If its sizes differ at the till, the dearest one in stock counts: nobody is asked
    -- for more in the shop than they were told.
    select distinct on (c.product_id) c.product_id, i.customer_price as price
    from public.pos_size_codes c
    join public.pos_items i on i.code = c.code
    -- Without a usable price at the till, the website keeps its own.
    where i.customer_price is not null
    order by c.product_id, (i.quantity >= 1) desc, i.customer_price desc
  )
  update public.products p
  -- Customers see what they pay and nothing else: no old price crossed out, so no percentage either.
  set price_pkr = d.price, compare_at_price_pkr = null
  from decided d
  where p.id = d.product_id and (p.price_pkr <> d.price or p.compare_at_price_pkr is not null);
  get diagnostics v_prices = row_count;

  insert into public.pos_sync as last (heard_at, changed_at)
  values (now(), case when v_stock + v_prices > 0 then now() end)
  on conflict (id) do update
  set heard_at = excluded.heard_at, changed_at = coalesce(excluded.changed_at, last.changed_at);

  return jsonb_build_object(
    'saved', v_saved,
    'older', jsonb_array_length(p_items) - v_saved,
    'stockChanged', v_stock,
    'priceChanged', v_prices
  ) || public.pos_report();
end;
$$;

revoke execute on function public.sync_pos_items(timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.sync_pos_items(timestamptz, jsonb) to service_role;
