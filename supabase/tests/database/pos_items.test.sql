-- The till's reports (202612260001_pos_items.sql): what they change on the website, and what they must leave alone.
-- Run it on a local database that has every migration: supabase test db. It takes everything back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(40);

delete from public.pos_items where true;
delete from public.pos_sync where true;

insert into public.products (id, sku, name, description, category, price_pkr, compare_at_price_pkr, status) values
  -- Each size has its own code; the product carries the code of the first.
  ('00000000-0000-4000-8000-00000000000a', 'TILL-A1', 'Two sizes', 'Typed here', 'shirts', 1000, null, 'active'),
  -- "Ask us": one size, with only the product's code.
  ('00000000-0000-4000-8000-00000000000b', 'till-b', 'One size', '', 'shirts', 1000, 1500, 'active'),
  -- Real sizes entered here, while the till has one code for all of them.
  ('00000000-0000-4000-8000-00000000000c', 'TILL-C', 'Shared code', '', 'shirts', 1000, null, 'active'),
  -- Not at the till at all.
  ('00000000-0000-4000-8000-00000000000d', 'TILL-NONE', 'Only here', '', 'shirts', 1000, 1200, 'active');
insert into public.product_variants (product_id, size_label, normalized_size, variant_sku, stock_qty) values
  ('00000000-0000-4000-8000-00000000000a', 'M', 'm', 'TILL-A1', 9),
  ('00000000-0000-4000-8000-00000000000a', 'L', 'l', 'TILL-A2', 9),
  ('00000000-0000-4000-8000-00000000000b', 'Ask us', 'ask us', null, 9),
  ('00000000-0000-4000-8000-00000000000c', 'S', 's', 'TILL-C', 2),
  ('00000000-0000-4000-8000-00000000000c', 'XL', 'xl', null, 3),
  ('00000000-0000-4000-8000-00000000000d', 'M', 'm', 'TILL-NONE', 4);

-- One report, sent the way the app does it: as service_role. The minute is when the till was read.
create function pg_temp.report(p_minute integer, p_items jsonb default '[]') returns jsonb
language plpgsql as $$
declare
  v_answer jsonb;
begin
  set local role service_role;
  v_answer := public.sync_pos_items(timestamptz '2026-12-26 10:00+05' + make_interval(mins => p_minute), p_items);
  reset role;
  return v_answer;
end;
$$;

create function pg_temp.item(p_code text, p_quantity numeric, p_retail numeric, p_discounted numeric default null) returns jsonb
language sql as $$
  select jsonb_build_object('code', p_code, 'name', 'Till ' || p_code, 'category', 'Till category', 'quantity', p_quantity, 'retailPrice', p_retail, 'discountedPrice', p_discounted);
$$;

-- "a: L=0 M=5 @1500" for every test product; a price to cross out comes after a slash.
create function pg_temp.shop() returns text
language sql as $$
  select string_agg(line, ' | ' order by sku) from (
    select upper(p.sku) as sku, right(p.id::text, 1) || ':' || string_agg(' ' || v.size_label || '=' || v.stock_qty, '' order by v.size_label) || ' @' || p.price_pkr || coalesce('/' || p.compare_at_price_pkr, '') as line
    from public.products p join public.product_variants v on v.product_id = p.id
    where p.id::text like '00000000-0000-4000-8000-00000000000_'
    group by p.id
  ) lines;
$$;

-- ---- A first report ----
create temp table answers (step text primary key, answer jsonb);
insert into answers values ('first', pg_temp.report(0, jsonb_build_array(
  pg_temp.item('TILL-A1', 5, 2000, 1500), pg_temp.item('TILL-A2', -2, 2000, 1500), pg_temp.item('TILL-B', 7, 3000, -400),
  pg_temp.item('TILL-C', 4, 2500), pg_temp.item('TILL-X', 6, 100), pg_temp.item('TILL-Y', 0, 100))));
select is(pg_temp.shop(), 'a: L=0 M=5 @1500 | b: Ask us=7 @3000 | c: S=2 XL=3 @2500 | d: M=4 @1000/1200', 'the till''s stock and what a customer pays are taken over; below zero is no stock and no offer');
select is(answer - 'unmatched' - 'stockDiffers' - 'priceDiffers', '{"saved": 6, "older": 0, "stockChanged": 3, "priceChanged": 3, "items": 6}', 'and counted') from answers where step = 'first';
select is(answer -> 'unmatched', '{"count": 2, "inStock": 1, "items": [{"code": "TILL-X", "name": "Till TILL-X", "till": 6.000, "price": 100}]}', 'codes the website doesn''t have are listed') from answers where step = 'first';
select is(answer -> 'stockDiffers', '{"count": 1, "items": [{"code": "TILL-C", "name": "Till TILL-C", "productId": "00000000-0000-4000-8000-00000000000c", "till": 4.000, "website": 5}]}', 'one code for several sizes: nobody guesses which size it was') from answers where step = 'first';
select is(answer -> 'priceDiffers', '{"count": 0, "items": []}', 'no price differs') from answers where step = 'first';
select is(name || '/' || description || '/' || category || '/' || status, 'Two sizes/Typed here/shirts/active', 'names, texts and status stay as typed here') from public.products where sku = 'TILL-A1';
select is(quantity, -2.000, 'the copy keeps the till''s own number') from public.pos_items where code = 'TILL-A2';
select isnt(changed_at, null, 'the change is dated') from public.pos_sync;

-- ---- Twice, late, and with nothing new ----
insert into answers values ('again', pg_temp.report(0, jsonb_build_array(pg_temp.item('TILL-A1', 5, 2000, 1500), pg_temp.item('TILL-B', 7, 3000, -400))));
select is(answer - 'unmatched' - 'stockDiffers' - 'priceDiffers', '{"saved": 2, "older": 0, "stockChanged": 0, "priceChanged": 0, "items": 6}', 'the same report twice changes nothing') from answers where step = 'again';
insert into answers values ('newer', pg_temp.report(2, jsonb_build_array(pg_temp.item('TILL-A1', 3, 2100))));
insert into answers values ('late', pg_temp.report(1, jsonb_build_array(pg_temp.item('TILL-A1', 8, 1900), pg_temp.item('TILL-A2', 1, 2100))));
select is(answer ->> 'older', '1', 'an older reading that arrives late is left out') from answers where step = 'late';
select is(pg_temp.shop(), 'a: L=1 M=3 @2100 | b: Ask us=7 @3000 | c: S=2 XL=3 @2500 | d: M=4 @1000/1200', 'but only for the codes that have a newer one');
update public.product_variants set stock_qty = 50 where variant_sku = 'TILL-A1';
insert into answers values ('empty', pg_temp.report(3));
select is(answer ->> 'stockChanged', '1', 'an empty report puts a count typed over by hand right again') from answers where step = 'empty';
select is(stock_qty, 3, 'with the till''s number') from public.product_variants where variant_sku = 'TILL-A1';

-- ---- One code for several sizes ----
insert into answers values ('sold out', pg_temp.report(4, jsonb_build_array(pg_temp.item('TILL-C', 0, 2500))));
select is(pg_temp.shop(), 'a: L=1 M=3 @2100 | b: Ask us=7 @3000 | c: S=0 XL=0 @2500 | d: M=4 @1000/1200', 'none left of a shared code: no size is left');
select is(answer #>> '{stockDiffers,count}', '0', 'and nothing differs any more') from answers where step = 'sold out';
insert into answers values ('restocked', pg_temp.report(5, jsonb_build_array(pg_temp.item('TILL-C', 3, 2500))));
select is(answer #>> '{stockDiffers,items,0,website}', '0', 'new stock on a shared code waits for a person') from answers where step = 'restocked';
update public.products set status = 'archived' where sku = 'TILL-C';
select is(public.pos_report() #> '{stockDiffers}', '{"count": 0, "items": []}', 'unless the product is archived');
select is(public.pos_report(0) #>> '{unmatched,count}', '2', 'and its code still isn''t an unknown one');
update public.products set status = 'active' where sku = 'TILL-C';

-- ---- Prices ----
insert into answers values ('two prices', pg_temp.report(6, jsonb_build_array(pg_temp.item('TILL-A1', 3, 2000), pg_temp.item('TILL-A2', 1, 2400))));
select is(price_pkr, 2400, 'sizes with different prices: the dearest counts') from public.products where sku = 'TILL-A1';
select is(answer -> 'priceDiffers', '{"count": 1, "items": [{"code": "TILL-A1", "name": "Till TILL-A1", "productId": "00000000-0000-4000-8000-00000000000a", "till": 2000, "website": 2400}]}', 'and the other is listed') from answers where step = 'two prices';
insert into answers values ('dear one gone', pg_temp.report(7, jsonb_build_array(pg_temp.item('TILL-A2', 0, 2400))));
select is(price_pkr, 2000, 'unless it is sold out') from public.products where sku = 'TILL-A1';
insert into answers values ('no price', pg_temp.report(8, jsonb_build_array(pg_temp.item('TILL-B', 7, 0))));
select is(price_pkr, 3000, 'no price at the till: ours stays') from public.products where sku = 'till-b';
select is(answer #>> '{priceDiffers,items,0,code}', 'TILL-B', 'and it is listed') from answers where step = 'no price';

-- ---- Discounts ----
insert into answers values ('discount', pg_temp.report(9, jsonb_build_array(
  pg_temp.item('TILL-A1', 3, 2000, 1400), pg_temp.item('TILL-B', 7, 3000, -400), pg_temp.item('TILL-C', 3, 2500, 2500))));
select is(pg_temp.shop(), 'a: L=0 M=3 @1400 | b: Ask us=7 @3000 | c: S=0 XL=0 @2500 | d: M=4 @1000/1200', 'a discount: customers see what they pay, and no price to cross out');
select is(answer #>> '{priceDiffers,count}', '0', 'the discounted price counts as the till''s') from answers where step = 'discount';
update public.products set compare_at_price_pkr = 9000 where sku = 'TILL-C';
insert into answers values ('sale over', pg_temp.report(10, jsonb_build_array(pg_temp.item('TILL-A1', 3, 2000))));
select is(price_pkr, 2000, 'the discount ends: back to the full price') from public.products where sku = 'TILL-A1';
select is(compare_at_price_pkr, null::integer, 'a price to cross out that was typed here goes: it would show as a percentage') from public.products where sku = 'TILL-C';

-- ---- A product added here later ----
insert into public.products (id, sku, name, category, price_pkr) values ('00000000-0000-4000-8000-00000000000e', 'TILL-X', 'Added later', 'shirts', 1);
insert into public.product_variants (product_id, size_label, normalized_size, variant_sku, stock_qty) values ('00000000-0000-4000-8000-00000000000e', 'M', 'm', 'TILL-X', 0);
insert into answers values ('added', pg_temp.report(11));
select is(v.stock_qty || ' @' || p.price_pkr, '6 @100', 'it has the till''s stock and price at the next report') from public.products p join public.product_variants v on v.product_id = p.id where p.sku = 'TILL-X';
select is(answer #>> '{unmatched,inStock}', '0', 'and leaves the list of unknown codes') from answers where step = 'added';

-- ---- The lists ----
insert into answers values ('many', pg_temp.report(12, (select jsonb_agg(pg_temp.item('TILL-N' || lpad(n::text, 2, '0'), n, 100)) from generate_series(1, 60) n)));
select is(jsonb_array_length(answer #> '{unmatched,items}') || ' of ' || (answer #>> '{unmatched,inStock}'), '50 of 60', 'the shop PC gets the first 50 names, and how many there are') from answers where step = 'many';
select is(jsonb_array_length(public.pos_report(null) #> '{unmatched,items}'), 60, 'the admin gets them all');
select is(public.pos_report(1) #>> '{unmatched,items,0,code}', 'TILL-N60', 'the best-stocked first');
select is(public.pos_report(0) #> '{unmatched}', '{"count": 61, "inStock": 60, "items": []}', 'or only how many');

-- ---- Who may do what ----
select ok(not has_function_privilege(r, 'public.sync_pos_items(timestamptz, jsonb)', 'execute'), r || ' can''t report') from unnest(array['anon', 'authenticated']) r;
select ok(not has_table_privilege('anon', 'public.pos_items', 'select'), 'visitors can''t read the till''s items');
select ok(not has_function_privilege('anon', 'public.pos_report(integer)', 'execute'), 'nor the list of differences');
select is(count(*), 2::bigint, 'the admin''s tables are closed by row level security') from pg_class where oid in ('public.pos_items'::regclass, 'public.pos_sync'::regclass) and relrowsecurity;
create function pg_temp.seen_by_a_stranger() returns bigint language plpgsql as $$
declare v bigint;
begin
  set local role authenticated;
  select count(*) into v from public.pos_items;
  reset role;
  return v;
end;
$$;
select is(pg_temp.seen_by_a_stranger(), 0::bigint, 'someone signed in who isn''t an admin sees none of it');
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000ff', 'owner@till.test');
insert into public.admin_users (user_id, role) values ('00000000-0000-4000-8000-0000000000ff', 'owner');
create function pg_temp.seen_by_the_owner() returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-0000000000ff", "role": "authenticated"}', true);
  set local role authenticated;
  select (public.pos_report(null) #>> '{unmatched,inStock}') || ' unmatched, last report known: ' || exists (select from public.pos_sync) into v;
  reset role;
  return v;
end;
$$;
select is(pg_temp.seen_by_the_owner(), '60 unmatched, last report known: true', 'the owner sees all of it');

select * from finish();
rollback;
