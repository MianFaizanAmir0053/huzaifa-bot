-- Landing pages: campaign and collection pages the shop builds in the admin (a cover photo, a short story and
-- hand-picked products) and shares on Instagram, TikTok and WhatsApp at /collections/<slug>. The store reads them
-- with the service role; customers never touch this table. Safe to run once in the SQL Editor, after every earlier
-- migration.

create table if not exists public.landing_pages (
  id uuid primary key default gen_random_uuid(),
  -- The address: /collections/<slug>. Lowercase letters and digits, single dashes between words.
  slug text not null unique check (length(slug) <= 60 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) between 1 and 80),
  -- Small line above the title ("New season", "Eid 2027").
  eyebrow text not null default '' check (length(eyebrow) <= 40),
  -- The story under the title. Plain text; a blank line starts a new paragraph.
  intro text not null default '' check (length(intro) <= 2000),
  -- landing/<page id>/<file> in the public product-images bucket, or null for a page without a cover photo.
  hero_image_path text check (hero_image_path is null or hero_image_path ~ '^landing/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  -- For search engines and link previews. Empty: the start of the intro is used.
  seo_description text not null default '' check (length(seo_description) <= 160),
  -- Hand-picked products in the order they are shown. A product that is later archived or deleted simply
  -- drops out of the page, so no foreign key holds it here.
  product_ids uuid[] not null default '{}' check (cardinality(product_ids) <= 200),
  -- Shown on the store's front page and in the menu.
  featured boolean not null default false,
  -- Null: a draft that only signed-in admins can open. Otherwise the page is live from this moment on, so a
  -- future time schedules it.
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists landing_pages_published_idx on public.landing_pages (published_at desc) where published_at is not null;

drop trigger if exists landing_pages_set_updated_at on public.landing_pages;
create trigger landing_pages_set_updated_at before update on public.landing_pages
for each row execute function public.set_updated_at();

alter table public.landing_pages enable row level security;
revoke all on public.landing_pages from anon, authenticated;
grant select, insert, update, delete on public.landing_pages to authenticated;
grant select, insert, update, delete on public.landing_pages to service_role;

drop policy if exists "admin manages landing pages" on public.landing_pages;
create policy "admin manages landing pages" on public.landing_pages
for all to authenticated
using ((select app_private.is_catalog_admin()))
with check ((select app_private.is_catalog_admin()));
