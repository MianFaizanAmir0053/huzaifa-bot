-- Packing and order history. Orders get a Packed step between Confirmed and Shipped and keep the courier's tracking
-- number. Every change to a placed order is written to order_events: when, who (someone signed in to the admin, the
-- customer placing it, or the system) and what changed. A trigger on orders writes it, so changes made by the bot,
-- the store, the admin or the SQL Editor all land in one place, and nobody can edit or delete the history.
-- Existing orders get their history from the times already on them.
-- Safe to run once in the SQL Editor, after the earlier migrations.

-- ---- Packed -----------------------------------------------------------------------------------------------------

-- A new enum value can't be used in the transaction that adds it, except inside plpgsql bodies (checked when they
-- run), which is the only place 'packed' appears below.
alter type public.order_status add value if not exists 'packed' after 'confirmed';

alter table public.orders
  add column if not exists packed_at timestamptz,
  -- The courier's tracking number, entered when the order is marked as shipped.
  add column if not exists tracking_number text check (tracking_number is null or length(tracking_number) between 1 and 100);

-- Owner (admin): move a confirmed order on: confirmed -> packed -> shipped -> delivered. Packing can be skipped.
create or replace function public.advance_order(p_order_id uuid, p_status public.order_status)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not (select app_private.is_catalog_admin()) then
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

-- Owner (admin): cancel an order that isn't delivered. Stock taken at confirmation is given back.
create or replace function public.cancel_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not (select app_private.is_catalog_admin()) then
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

-- ---- History ----------------------------------------------------------------------------------------------------

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  -- A status (placed, confirmed, packed, shipped, delivered, cancelled), or details, note, tracking, credit,
  -- customer_told.
  kind text not null check (kind ~ '^[a-z_]{1,40}$'),
  -- admin: someone signed in to the admin. customer: placing the order. system: the bot, the store or the database.
  actor text not null check (actor in ('admin', 'customer', 'system')),
  actor_id uuid,
  actor_email text check (actor_email is null or length(actor_email) <= 320),
  -- What changed, e.g. {"from": "confirmed"} or {"changes": {"address": {"from": "…", "to": "…"}}}.
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists order_events_order_idx on public.order_events (order_id, created_at, id);

-- Append-only: only the functions below (running as the table's owner) write to it.
alter table public.order_events enable row level security;
revoke all on public.order_events from anon, authenticated, service_role;
grant select on public.order_events to authenticated, service_role;

drop policy if exists "admin reads order history" on public.order_events;
create policy "admin reads order history" on public.order_events
for select to authenticated using ((select app_private.is_catalog_admin()));

-- Writes one order's change to the history. Columns added by later migrations are read through to_jsonb, so the
-- trigger keeps working whichever of them exist.
create or replace function app_private.log_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_admin boolean := coalesce(v_claims ->> 'role' = 'authenticated' and v_claims ->> 'sub' is not null, false);
  v_actor text := case when v_admin then 'admin' else 'system' end;
  v_actor_id uuid := case when v_admin then (v_claims ->> 'sub')::uuid end;
  v_actor_email text := case when v_admin then left(v_claims ->> 'email', 320) end;
  v_new jsonb := to_jsonb(new);
  v_old jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_field text;
  v_name text;
begin
  -- A cart the bot is still filling in isn't an order yet.
  if new.status = 'draft' then
    return null;
  end if;

  if tg_op = 'INSERT' then
    insert into public.order_events (order_id, kind, actor, detail)
    values (new.id, 'placed', 'customer', jsonb_build_object('channel', coalesce(v_new ->> 'channel', 'whatsapp')));
    return null;
  end if;
  if old.status = 'draft' then
    insert into public.order_events (order_id, kind, actor, detail)
    values (new.id, 'placed', 'customer', jsonb_build_object('channel', coalesce(v_new ->> 'channel', 'whatsapp')));
    return null;
  end if;

  v_old := to_jsonb(old);
  -- The checkout finishing the order it has just placed (totals, delivery charge) is part of placing it.
  if (v_old ->> 'placed_at')::timestamptz = now() then
    return null;
  end if;

  if new.status is distinct from old.status then
    insert into public.order_events (order_id, kind, actor, actor_id, actor_email, detail)
    values (new.id, new.status::text, v_actor, v_actor_id, v_actor_email,
            jsonb_strip_nulls(jsonb_build_object('from', old.status::text, 'reason', case when new.status = 'cancelled' then new.cancel_reason end)));
  end if;

  foreach v_field in array array['customer_name', 'phone', 'address', 'city', 'email', 'customer_note', 'payment_method', 'delivery_fee_pkr'] loop
    if (v_new -> v_field) is distinct from (v_old -> v_field) then
      v_changes := v_changes || jsonb_build_object(v_field, jsonb_build_object('from', v_old -> v_field, 'to', v_new -> v_field));
    end if;
  end loop;
  if v_changes <> '{}'::jsonb then
    insert into public.order_events (order_id, kind, actor, actor_id, actor_email, detail)
    values (new.id, 'details', v_actor, v_actor_id, v_actor_email, jsonb_build_object('changes', v_changes));
  end if;

  if new.internal_note is distinct from old.internal_note then
    insert into public.order_events (order_id, kind, actor, actor_id, actor_email, detail)
    values (new.id, 'note', v_actor, v_actor_id, v_actor_email, jsonb_strip_nulls(jsonb_build_object('text', left(new.internal_note, 300))));
  end if;

  if (v_new ->> 'tracking_number') is distinct from (v_old ->> 'tracking_number') then
    insert into public.order_events (order_id, kind, actor, actor_id, actor_email, detail)
    values (new.id, 'tracking', v_actor, v_actor_id, v_actor_email, jsonb_strip_nulls(jsonb_build_object('number', v_new ->> 'tracking_number')));
  end if;

  if (v_new ->> 'influencer_id') is distinct from (v_old ->> 'influencer_id') then
    -- The influencers table exists whenever orders have the influencer_id column. The name is kept, so the history
    -- still reads right after the influencer is renamed or deleted.
    if v_new ->> 'influencer_id' is not null then
      select i.name into v_name from public.influencers i where i.id = (v_new ->> 'influencer_id')::uuid;
    end if;
    insert into public.order_events (order_id, kind, actor, actor_id, actor_email, detail)
    values (new.id, 'credit', v_actor, v_actor_id, v_actor_email, jsonb_strip_nulls(jsonb_build_object('influencer_id', v_new ->> 'influencer_id', 'name', v_name)));
  end if;

  return null;
end;
$$;

revoke execute on function app_private.log_order_change() from public, anon, authenticated;

drop trigger if exists orders_log_changes on public.orders;
create trigger orders_log_changes after insert or update on public.orders
for each row execute function app_private.log_order_change();

-- Owner (admin): notes in the history whether the customer was told about a step on WhatsApp. Messages to website
-- customers aren't kept anywhere else.
create or replace function public.record_order_notice(p_order_id uuid, p_update text, p_sent boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
begin
  if not (select app_private.is_catalog_admin()) then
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

-- Orders placed before this migration: their history from the times on them. Who confirmed, shipped or cancelled
-- them wasn't recorded, so those steps carry no name.
insert into public.order_events (order_id, kind, actor, detail, created_at)
select o.id, step.kind, step.actor, step.detail || '{"from_times": true}'::jsonb, step.at
from public.orders o
cross join lateral (
  values
    ('placed', 'customer', o.placed_at, jsonb_build_object('channel', coalesce(to_jsonb(o) ->> 'channel', 'whatsapp'))),
    ('confirmed', 'system', o.confirmed_at, '{}'::jsonb),
    ('shipped', 'system', o.shipped_at, '{}'::jsonb),
    ('delivered', 'system', o.delivered_at, '{}'::jsonb),
    ('cancelled', 'system', o.cancelled_at, jsonb_strip_nulls(jsonb_build_object('reason', o.cancel_reason)))
) as step(kind, actor, at, detail)
where o.status <> 'draft'
  and step.at is not null
  and not exists (select 1 from public.order_events e where e.order_id = o.id);
