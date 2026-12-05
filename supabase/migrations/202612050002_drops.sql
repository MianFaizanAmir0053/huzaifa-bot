-- Drops: a landing page whose products stay hidden until it goes live. Before that, its link shows a countdown
-- and visitors can leave a WhatsApp number to be told when it opens.

alter table public.landing_pages add column if not exists is_drop boolean not null default false;

-- ---- Hidden until launch ----------------------------------------------------------------------------------------

-- A product on a drop that isn't live yet (a draft, or scheduled for later) can't be ordered, on the website or
-- through the WhatsApp bot. The store and the bot leave these products out already; this catches a request made
-- by hand. A product on several drops waits for all of them.
create or replace function app_private.refuse_unreleased_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.landing_pages lp
    where lp.is_drop
      and new.product_id = any (lp.product_ids)
      and (lp.published_at is null or lp.published_at > now())
  ) then
    raise exception 'product_not_released' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function app_private.refuse_unreleased_products() from public, anon, authenticated, service_role;

drop trigger if exists order_items_refuse_unreleased on public.order_items;
create trigger order_items_refuse_unreleased
before insert or update of product_id on public.order_items
for each row execute function app_private.refuse_unreleased_products();

-- ---- Sign-ups ---------------------------------------------------------------------------------------------------

-- WhatsApp numbers left on a drop's countdown page. Written only through join_drop_list() below; the owner reads
-- them, marks who was messaged and removes people who ask.
create table if not exists public.drop_signups (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.landing_pages(id) on delete cascade,
  -- Digits with the country code, like 923001234567.
  phone text not null check (phone ~ '^[1-9][0-9]{9,14}$'),
  name text check (name is null or char_length(name) between 1 and 60),
  client_hash text check (client_hash is null or char_length(client_hash) <= 64),
  created_at timestamptz not null default now(),
  messaged_at timestamptz,
  unique (page_id, phone)
);

create index if not exists drop_signups_page_created_idx on public.drop_signups (page_id, created_at desc);
create index if not exists drop_signups_client_hash_idx on public.drop_signups (client_hash, created_at desc) where client_hash is not null;

alter table public.drop_signups enable row level security;
revoke all on public.drop_signups from anon, authenticated;
grant select, delete on public.drop_signups to authenticated;
grant update (messaged_at) on public.drop_signups to authenticated;
grant select, insert, update, delete on public.drop_signups to service_role;

drop policy if exists "admin reads drop signups" on public.drop_signups;
create policy "admin reads drop signups" on public.drop_signups
for select to authenticated using ((select app_private.is_catalog_admin()));

drop policy if exists "admin marks drop signups" on public.drop_signups;
create policy "admin marks drop signups" on public.drop_signups
for update to authenticated using ((select app_private.is_catalog_admin())) with check ((select app_private.is_catalog_admin()));

drop policy if exists "admin removes drop signups" on public.drop_signups;
create policy "admin removes drop signups" on public.drop_signups
for delete to authenticated using ((select app_private.is_catalog_admin()));

-- From the countdown page (the website calls it with the service role after checking the form). Only while the
-- drop is scheduled, at most 10 sign-ups an hour from one address; the same number twice stays one entry.
-- Returns 'joined', 'live' (it opened meanwhile), 'not_found', 'too_many' or 'full'.
create or replace function public.join_drop_list(p_page_id uuid, p_phone text, p_name text, p_client_hash text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_opens_at timestamptz;
begin
  select lp.published_at into v_opens_at
  from public.landing_pages lp
  where lp.id = p_page_id and lp.is_drop;
  if not found or v_opens_at is null then
    return 'not_found';
  end if;
  if v_opens_at <= now() then
    return 'live';
  end if;

  if p_client_hash is not null
     and (select count(*) from public.drop_signups s where s.client_hash = p_client_hash and s.created_at > now() - interval '1 hour') >= 10 then
    return 'too_many';
  end if;
  if (select count(*) from public.drop_signups s where s.page_id = p_page_id) >= 20000 then
    return 'full';
  end if;

  insert into public.drop_signups (page_id, phone, name, client_hash)
  values (p_page_id, p_phone, nullif(trim(p_name), ''), p_client_hash)
  on conflict (page_id, phone) do update set name = coalesce(excluded.name, public.drop_signups.name);
  return 'joined';
end;
$$;

revoke execute on function public.join_drop_list(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.join_drop_list(uuid, text, text, text) to service_role;
