-- Influencer links. Each influencer gets a code: /r/<code> (or any store page with ?ref=<code>) opens the store,
-- counts the visit and remembers the influencer in a cookie for 30 days. A website order placed in that time is
-- credited to them, and the owner can credit a WhatsApp order to them by hand. influencer_stats answers the
-- admin's visits, orders and sales per influencer in one round trip.
-- Safe to run once in the SQL Editor, after 202612020001_storefront.sql.

-- ---- Influencers ------------------------------------------------------------------------------------------------

create table if not exists public.influencers (
  id uuid primary key default gen_random_uuid(),
  -- The code in their link: /r/<code>. Lowercase letters and digits, single dashes between words.
  code text not null unique check (length(code) between 2 and 30 and code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 1 and 80),
  -- Their handle, number or deal, for the owner's eyes only.
  note text not null default '' check (length(note) <= 500),
  -- Their share of the items' price (delivery left out) on delivered orders. Null: no commission.
  commission_percent numeric(5, 2) check (commission_percent is null or (commission_percent > 0 and commission_percent <= 100)),
  -- Paused: the link still opens the store, but visits and orders are no longer credited to them.
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists influencers_set_updated_at on public.influencers;
create trigger influencers_set_updated_at before update on public.influencers
for each row execute function public.set_updated_at();

alter table public.influencers enable row level security;
revoke all on public.influencers from anon, authenticated;
grant select, insert, update, delete on public.influencers to authenticated;
grant select on public.influencers to service_role;

drop policy if exists "admin manages influencers" on public.influencers;
create policy "admin manages influencers" on public.influencers
for all to authenticated
using ((select app_private.is_catalog_admin()))
with check ((select app_private.is_catalog_admin()));

-- ---- Orders -----------------------------------------------------------------------------------------------------

-- Who sent the customer. Deleting the influencer keeps the order and only forgets who sent it.
alter table public.orders
  add column if not exists influencer_id uuid references public.influencers(id) on delete set null;

create index if not exists orders_influencer_idx on public.orders (influencer_id, placed_at desc) where influencer_id is not null;

-- ---- Visits -----------------------------------------------------------------------------------------------------

-- One row per visit through an influencer's link. Repeat clicks from one browser within 30 minutes are left out
-- by the store before they get here.
create table if not exists public.influencer_visits (
  id bigint generated always as identity primary key,
  influencer_id uuid not null references public.influencers(id) on delete cascade,
  -- Salted hash of the visitor's address; only used to stop one source from flooding the count.
  client_hash text check (client_hash is null or length(client_hash) <= 64),
  created_at timestamptz not null default now()
);

create index if not exists influencer_visits_influencer_idx on public.influencer_visits (influencer_id, created_at desc);
create index if not exists influencer_visits_client_idx on public.influencer_visits (client_hash, created_at desc) where client_hash is not null;

alter table public.influencer_visits enable row level security;
revoke all on public.influencer_visits from anon, authenticated;
grant select on public.influencer_visits to authenticated;
grant select, insert on public.influencer_visits to service_role;

drop policy if exists "admin reads influencer visits" on public.influencer_visits;
create policy "admin reads influencer visits" on public.influencer_visits
for select to authenticated using ((select app_private.is_catalog_admin()));

-- Store (service role): counts one visit through an influencer's link. False when the influencer is unknown or
-- paused, or when one address has sent more than 120 visits in the last hour (a script, not people).
create or replace function public.count_influencer_visit(p_influencer_id uuid, p_client_hash text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.influencers i where i.id = p_influencer_id and i.active) then
    return false;
  end if;
  if p_client_hash is not null and (
    select count(*) from public.influencer_visits v
    where v.client_hash = p_client_hash and v.created_at > now() - interval '1 hour'
  ) >= 120 then
    return false;
  end if;
  insert into public.influencer_visits (influencer_id, client_hash) values (p_influencer_id, p_client_hash);
  return true;
end;
$$;

revoke execute on function public.count_influencer_visit(uuid, text) from public, anon, authenticated;
grant execute on function public.count_influencer_visit(uuid, text) to service_role;

-- Store (service role): credits a website order placed in the last day to the influencer whose link the customer
-- came through. Leaves an order alone when it is already credited or the influencer is paused.
create or replace function public.credit_web_order(p_access_token uuid, p_influencer_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with credited as (
    update public.orders o
    set influencer_id = i.id
    from public.influencers i
    where o.access_token = p_access_token
      and o.channel = 'web'
      and o.influencer_id is null
      and o.placed_at > now() - interval '1 day'
      and i.id = p_influencer_id
      and i.active
    returning o.id
  )
  select exists (select 1 from credited);
$$;

revoke execute on function public.credit_web_order(uuid, uuid) from public, anon, authenticated;
grant execute on function public.credit_web_order(uuid, uuid) to service_role;

-- ---- Numbers ----------------------------------------------------------------------------------------------------

-- Admin: visits, orders and sales per influencer for [p_from, p_to); a null end means no limit on that side.
-- Like the analytics page, orders count once placed and not cancelled, and sales are the items without delivery.
-- web_orders are the ones placed in the online store, to compare with visits (WhatsApp orders are credited by hand).
create or replace function public.influencer_stats(p_from timestamptz default null, p_to timestamptz default null, p_influencer_id uuid default null)
returns table (
  influencer_id uuid,
  visits bigint,
  orders bigint,
  web_orders bigint,
  sales_pkr bigint,
  delivered_orders bigint,
  delivered_sales_pkr bigint,
  cancelled_orders bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (select app_private.is_catalog_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_from is not null and p_to is not null and p_to <= p_from then
    raise exception 'bad_range' using errcode = '22023';
  end if;

  return query
  select
    i.id,
    coalesce(v.visits, 0)::bigint,
    coalesce(s.orders, 0)::bigint,
    coalesce(s.web_orders, 0)::bigint,
    coalesce(s.sales, 0)::bigint,
    coalesce(s.delivered_orders, 0)::bigint,
    coalesce(s.delivered_sales, 0)::bigint,
    coalesce(s.cancelled, 0)::bigint
  from public.influencers i
  left join lateral (
    select count(*) as visits
    from public.influencer_visits x
    where x.influencer_id = i.id
      and (p_from is null or x.created_at >= p_from)
      and (p_to is null or x.created_at < p_to)
  ) v on true
  left join lateral (
    select
      count(*) filter (where y.status <> 'cancelled') as orders,
      count(*) filter (where y.status <> 'cancelled' and y.channel = 'web') as web_orders,
      sum(y.items_total_pkr) filter (where y.status <> 'cancelled') as sales,
      count(*) filter (where y.status = 'delivered') as delivered_orders,
      sum(y.items_total_pkr) filter (where y.status = 'delivered') as delivered_sales,
      count(*) filter (where y.status = 'cancelled') as cancelled
    from public.orders y
    where y.influencer_id = i.id
      and y.status <> 'draft'
      and y.placed_at is not null
      and (p_from is null or y.placed_at >= p_from)
      and (p_to is null or y.placed_at < p_to)
  ) s on true
  where p_influencer_id is null or i.id = p_influencer_id;
end;
$$;

revoke execute on function public.influencer_stats(timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.influencer_stats(timestamptz, timestamptz, uuid) to authenticated;
