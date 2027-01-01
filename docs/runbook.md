# Operations Runbook

## 1. Supabase

1. Apply every file in `supabase/migrations/` in filename order (SQL Editor or `supabase db push`). Later files depend on earlier ones.
2. The storage buckets (`product-images` public, `inbound-media` private) are created by `202609280004_create_storage_buckets.sql`.
3. Create the owner: from `apps/web`, run `ADMIN_PASSWORD='…' pnpm create-admin`. It creates the Auth user for `ADMIN_EMAIL` and its `admin_users` row as the owner. Safe to re-run. Only this account can sign in to the admin.
4. Check: sign in at `/login`; Products and Conversations load.

Features that switch on with a migration (the code works without them and turns them on by itself once applied):

| Migration | Turns on |
| --- | --- |
| `202609290002_contact_phone.sql` | Stores the real number behind WhatsApp's hidden "@lid" ids (tap-to-chat links). |
| `202609290003_orders.sql` | Orders in the chat, with **Orders** and **Customers** in the admin. They also need `202612020001` and `202612050004`; until all three are applied the bot hands buyers to you. |
| `202609290004_product_embeddings.sql` | Meaning search (pgvector). After applying it, press **Products → Update search index** once. |
| `202610060001_order_followups.sql` | Nothing any more (its reminders were removed on 2026-12-06). Applying it does no harm. |
| `202610060002_product_image_embeddings.sql` | Photo search: a customer's photo (often a screenshot of your own post) is matched against your product photos, and the AI compares the closest ones by eye before saying it's the same item. After applying it, press **Products → Update search index** once; new photos are indexed by themselves. |
| `202612020001_storefront.sql` | Sale prices, featured products and colour groups on the catalog website, and stock edits under **Inventory**. Also how an order in the chat is paid, and the figures under **Analytics**. Its website checkout, visit counting and customer list are no longer used: those were removed on 2026-12-06. |
| `202612050001_landing_pages.sql` | Nothing any more: landing pages were removed on 2026-12-06. Applying it does no harm and keeps the files in order; its tables stay empty. |
| `202612050002_drops.sql` | Nothing any more (drops were removed with landing pages). Same as above. |
| `202612050003_influencers.sql` | Nothing any more (influencer links were removed on 2026-12-06). Same as above. |
| `202612050004_order_packing_history.sql` | Orders in the chat: the courier's tracking ID and each order's history. |
| `202612050005_staff_roles.sql` | Marks the owner in `admin_users` (role `owner`); only that account signs in to the admin. Staff accounts were removed on 2026-12-06 (section 6). Apply after `202612050004`. |
| `202612260001_pos_items.sql` | Stock and prices from the shop's till (Candela POS): a copy of every item at the till, and the function behind `POST /api/pos/stock` that makes stock and prices here follow it. Setup: section 7. |

Each file is safe to run once in the SQL Editor (paste the whole file, Run). They were tested on Postgres 17 with pgvector before release.

Never put the service-role key in a `NEXT_PUBLIC_` variable.

## 2. Vercel (web + brain)

1. New project from the repo, **Root Directory `apps/web`**, framework Next.js, Node 22. Also set two build variables: `ENABLE_EXPERIMENTAL_COREPACK=1`, so the install uses the pnpm pinned in the root `package.json` (an older pnpm may refuse the lockfile, whose WhatsApp patch is set up the pnpm 10 way), and `PUPPETEER_SKIP_DOWNLOAD=true`, so the install doesn't download the gateway's Chromium, which the web app never uses.
2. Environment variables (Production): everything in `apps/web/.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), `SUPABASE_SERVICE_ROLE_KEY`
   - `GATEWAY_HMAC_SECRET`, `GATEWAY_ADMIN_TOKEN` — same values as Railway
   - `GATEWAY_BASE_URL` — the Railway public URL (e.g. `https://gateway-production.up.railway.app`)
   - `SUPPORT_WA_ID` — owner's alert number, `923001234567@c.us` format. Used until an admin number is saved under **Admin → WhatsApp**
   - `ADMIN_EMAIL`, `STORE_CURRENCY=PKR`
   - `GEMINI_API_KEY` — one key or several comma-separated keys (rotated; a rate-limited key fails over to the next)
   - `GEMINI_MODEL_PRO` (writes every reply, default `gemini-flash-latest`), `GEMINI_MODEL_FALLBACKS` (tried next when that one is slow or overloaded, e.g. `gemini-3.6-flash`), `GEMINI_MODEL_FAST` (chat summaries, and the last resort for replies, default `gemini-flash-lite-latest`)
   - `GEMINI_EMBEDDING_MODEL` (optional, meaning search, default `gemini-embedding-001`; after changing it press **Products → Update search index**)
   - `GEMINI_IMAGE_EMBEDDING_MODEL` (optional, photo search, default `gemini-embedding-2`, which embeds images; after changing it press **Products → Update search index**)
   - `APP_BASE_URL` (optional, e.g. `https://shop.example.com`): the website's public address, used for the product link inside each **Chat on WhatsApp** message, the sitemap, and the bot's links: every product card it sends ends with that product's page, its "you may also like" message links each piece and the category, and it sends the catalog link when a customer asks for the website. On Vercel the production URL is used automatically. The bot ignores a `localhost`, private-network or malformed address (so a laptop running `next dev` never sends customers dead links); without a usable address it links nothing and otherwise works the same.
   - `CRON_SECRET` — random, 16+ chars; Vercel sends it to the daily media cleanup (`vercel.json`)
   - `POS_SYNC_SECRET` (optional, random, 32+ chars): opens `POST /api/pos/stock`, where the shop PC reports the till's stock and prices (section 7). Don't reuse `GATEWAY_HMAC_SECRET`: a secret kept on the shop PC should open nothing else.
   - Gemini free tier: keys from one Google project share its limits (about 20 requests a day on `gemini-flash-latest`, a few per minute on the others), and Google may use what is sent through them, addresses and payment screenshots included. For real traffic enable billing on that project; the bot then keeps using the stronger model. Once the limit of a day is used up, customers wait for their answer until Google resets it (see "Waits for the AI" below).
   - Optional, replies through an OpenAI-compatible service instead of Google: `AI_BASE_URL` (its `/v1` address) and `AI_API_KEY` (one key or several, comma-separated), with `AI_MODEL_PRO`, `AI_MODEL_FALLBACKS` and `AI_MODEL_FAST` naming its models. When both are set, replies, summaries and photo reading go only there; meaning and photo search keep using `GEMINI_API_KEY`. If that account runs out of credit, every reply falls back to the keyword rules: keep it topped up, or leave `AI_BASE_URL` unset to answer with the Gemini keys.
3. Deploy, then open `/login`.

Gateway endpoints (HMAC-signed, `x-huzaifa-timestamp` + `x-huzaifa-signature` = hex SHA-256 HMAC of `<timestamp>.<raw body>`, 5-minute window, 64 KB max):
`POST /api/gateway/messages`, `POST /api/gateway/media-upload`, `POST /api/gateway/deliveries`, `POST /api/gateway/owner-messages`.

## 3. Railway (WhatsApp gateway)

1. New service from the repo. Railway reads `apps/gateway/railway.json` (Dockerfile build from the repo root). If asked, set the config path to `apps/gateway/railway.json`.
2. Variables: everything in `apps/gateway/.env.example`, with `BRAIN_BASE_URL` = the Vercel URL, `WHATSAPP_AUTH_PATH=/data/wwebjs-auth`, `WEBHOOK_TIMEOUT_MS=45000` and `PRODUCT_MEDIA_ORIGIN` = your Supabase project URL (required: product photos are only fetched from there). A `FOLLOWUP_INTERVAL_MS` left from an older setup is ignored; you can delete it. `WHATSAPP_USER_AGENT` (optional) replaces the desktop Chrome identity shown to WhatsApp: set it to a current Chrome only if linking is refused as an outdated browser.
3. **Volume**: attach a volume mounted at `/data`. Railway mounts volumes as root while the image runs as the `node` user, so also set `RAILWAY_RUN_UID=0`; otherwise the WhatsApp login can't be saved and you'd rescan the QR after every restart.
4. Generate a public domain for the service (needed for `GATEWAY_BASE_URL`).
5. Check `GET /health/live` → 200. Open the admin → WhatsApp and scan the QR with the **bot** phone (WhatsApp → Settings → Linked devices).
6. Redeploy once and confirm the admin shows **Connected** without a new QR. The old container gets 45 seconds to close WhatsApp's browser cleanly (`drainingSeconds` in `railway.json`; Railway's own default is 0, which can cost the login).
7. The gateway looks after itself while connected: every minute it checks that WhatsApp Web still answers (three failures in a row restart the browser on the same session, no new QR), a crashed page or browser is restarted at once, and every 5 minutes it looks for unread customer messages that never came through. Those are answered late, with an apology; if they arrived while it looked connected, the hooks are broken and it restarts itself (at most once per 10 minutes, at most 6 automatic restarts an hour). After any start it also answers customers who wrote while it was down: the last 6 hours by day, only the last hour at night (10pm–9am Pakistan time), and in the morning everything since 9pm. Chats from before the number was linked are never answered (the link time is kept in `linked-at` next to the session files). `GET /health/ready` is 503 while not connected or while checks fail; the admin WhatsApp page shows the last message received, the last check, automatic restarts and recovered messages.
8. **whatsapp-web.js patch:** the version is pinned to 1.34.7, and `patches/whatsapp-web.js@1.34.7.patch` brings three fixes of 1.34.8 into it on install: message ids, which WhatsApp Web renamed in July 2026 (`id._serialized` became `id.$1`: without it no chat list, which finding missed messages needs, and no "typing…"); customers' photos, voice notes and videos, which WhatsApp Web no longer hands out the old way (found on 2026-12-26: the bot said that it couldn't open any photo); and photos the bot sends. 1.34.8 is out since 2026-11-12, but it also starts up and links numbers in a new way: to move to it, set the version, delete the patch (`patchedDependencies` in `pnpm-workspace.yaml`) and test linking a number and a photo in both directions before customers depend on it. The admin WhatsApp page warns when the chat list can't be read.
9. **A number that is also someone's personal WhatsApp:** set `IGNORE_SAVED_CONTACTS=true`. People saved in that phone's contacts are then never answered by the bot (also not after downtime), and nothing from their chats is stored; the WhatsApp page counts what was ignored. A dedicated shop number is still the better setup.

## 4. Go-live checklist

- Fill **Admin → Shop info** (delivery, payment, returns, hours, address, delivery charges) and paste 20–30 real chats as tone examples.
- Run `pnpm --filter @huzaifa/web eval` and keep the score before/after prompt or model changes.
- Test from a second phone: greeting (bot disclosure appears once), product by name, product by photo, size follow-up ("medium hai?"), sold-out size, "human" → owner alert with wa.me link, owner replies in WhatsApp, bot stays silent, Resume bot in admin, bot answers again.
- Admin → Conversations shows no red "Problems in the last 24 hours".
- Change a size's stock to 0 and ask again; the reply must say not in stock.
- Orders in the chat: under **Admin → Shop info → Orders in the chat** write the account numbers and tick **The bot takes orders and asks for the payment**. From the second phone, ask for a product, pick a size and say you want to order it. The bot asks for the name and address, then sends the total with the delivery charge and the account numbers. Send a picture of a payment: the owner number gets "Payment proof for order #…", and the order is under **Admin → Orders → New**. Write what has arrived in your account and press **Payment received**, then **Dispatched** with a tracking ID; the second phone gets both messages. At the end choose **The parcel came back**, so that the pieces are for sale again.
- Buying with that switched off: the bot confirms the item and size and says the team will confirm the order there; the owner number gets an alert with "Wants to order: <item>, size <X>" and the product's name, code and price. Asking about delivery gets the charge set in **Shop info** either way.
- Meaning search (after the embeddings migration): **Products → Update search index**, then ask for something by another name (e.g. "chadar" for a dupatta).
- Photo search (after the photo migration and with product photos uploaded): **Products → Update search index**, then send a screenshot of one of your product posts from the second phone. The bot should show that product and say it's the one; a photo of something you don't sell should get "don't have that exact one" plus the closest items. Each run's photo matches and timings are in `agent_runs.candidate_scores.photo`.
- Catalog website: fill **Admin → Website**, including **The bot's WhatsApp number**. On a phone, open the site, pick a category tab, add a filter and search for something by name (e.g. "levis jeans"). Tap **Chat on WhatsApp** under a product: WhatsApp opens a chat with the bot's number, with a message naming the product, its code and its link. Send it from the second phone and check that the bot shows exactly that piece (not a similar one). Archive a product or set a size's stock to 0, and within a minute the website shows it gone or sold out.
- The bot's links: set `APP_BASE_URL` to the live website (or rely on Vercel's production URL) and redeploy. From the second phone ask for a product: its card ends with the product's page, and after one or two cards a short "you may also like" message lists related pieces with their pages and the category's page; open the links. Ask "website ka link bhej do": the bot sends the catalog's address. With no usable address (unset, or `localhost`), cards carry no link and the bot never mentions the website.
- Colours of one design: for a product in several colours (same colour group, or codes like `HZ602-BLA` / `HZ602-IVO`), ask for it from the second phone. One card comes, named with its colour and listing the others ("Aur colours: Ivory, White"); asking for "saare colours" or naming two colours shows each. Right after the cards, write "yehi dikha do": the cards come again, never "they were sent above".
- Order question: from the second phone ask "mera order kahan hai?". The bot says where the order from this chat stands, with the tracking ID once it is dispatched. Where it knows of none, it says the team will reply there, and the owner number gets an alert.
- Admin sign-in: only the `ADMIN_EMAIL` account gets in. Old staff accounts are refused ("not allowed to use the admin console"); delete them in Supabase → Authentication.

## 5. Recovery

| Symptom | Action |
| --- | --- |
| Admin WhatsApp page: "not reachable" | Railway service down or wrong `GATEWAY_BASE_URL`. |
| "rejected the admin token" | `GATEWAY_ADMIN_TOKEN` differs between Vercel and Railway. |
| QR shown after every restart | Volume not mounted at `/data`, or `RAILWAY_RUN_UID=0` missing. |
| Stuck "Disconnected" | Restart session in admin; if it persists, Unlink number and rescan. |
| "WhatsApp kept failing… stopped restarting it" | Six automatic restarts in an hour didn't help: check the bot phone is online and still lists the device under Linked devices, then press Restart session (it also resets the count). Still failing: Unlink number and link again. |
| Customer photos arrive without the picture, or the WhatsApp page says it can't read the chat list | whatsapp-web.js is out of step with WhatsApp Web: check that the install applied `patches/whatsapp-web.js@1.34.7.patch` (Railway build log, or `node_modules/.pnpm/whatsapp-web.js@1.34.7_patch*`), then look for a newer whatsapp-web.js release. The gateway's log has the reason, after “Customer's file could not be opened”. |
| Connected, but customers get no reply | The gateway notices this itself within ~5 minutes ("WhatsApp stopped reporting incoming messages" in its log), answers the missed messages and restarts the browser. If it keeps happening, check the gateway log for health-check failures and update `whatsapp-web.js`. |
| Friends or family got bot replies | The number is also a personal WhatsApp: set `IGNORE_SAVED_CONTACTS=true` on the gateway (see Railway step 9), or move the bot to a dedicated number. Meanwhile, replying yourself in that chat makes the bot step back there. |
| Customers get the "temporary problem" message | Brain unreachable: check Vercel logs; webhook 401 = HMAC mismatch or clock skew, 503 = missing env. |
| Replies "not delivered" in a chat | WhatsApp not connected at send time; check WhatsApp page. |
| Support alert failed on a handoff | Same as above; the chat stays paused, call the customer from the Conversations page. |
| Bot silent for one customer | You (or someone on the bot phone) replied in that chat, so the bot stepped back — turn "Bot" on at the top of the chat; or the chat sent more than 8 messages in a minute. |
| "Waits for the AI" in admin | Gemini was at its limit, overloaded or too slow. Nobody gets a ready-made reply for that: the message is kept (`agent_runs.outcome = 'waiting'`, no migration) and the gateway asks for its answer again after 30 seconds, then less often, up to every 5 minutes (10 when the limit of the day is used up). Orders, payments, sold-out pieces and "I want a person" are still answered at once. Reply yourself and the bot leaves that chat to you. After 5 minutes you get one WhatsApp alert with who waits; after 24 hours the bot gives up. Happens often: enable billing for the Gemini project. |
| "AI errors" in admin | Gemini keys invalid, or the service refuses: that doesn't pass by itself, so the bot answers with keyword rules meanwhile (buyers and order questions go to you). Overloaded models are skipped for 5 minutes, rate-limited ones for 1, used-up daily quotas are rechecked hourly. Each run's model attempts and timings are in `agent_runs.candidate_scores.attempts`. |
| Website or admin can't load anything | Check that the Supabase project is running: free projects are paused after a week without use, and their address then stops resolving. Restore it in the Supabase dashboard. |
| The website has no **Chat on WhatsApp** buttons | **Admin → Website** has no WhatsApp number yet: enter the bot's number there. |
| The bot's cards carry no website link | `APP_BASE_URL` is unset, or set to a `localhost` or private address, which the bot ignores on purpose. Set it to the public website address in Vercel and redeploy. |
| Several colours of one design appear as separate products to the bot | It groups colours by **colour group** or by the code before the colour (`HZ602-BLA`, `HZ602-IVO`), never by the name alone (different designs often share a plain name). Give such products one colour group (needs `202612020001_storefront.sql`) or codes that share the design part. |
| Meaning search panel says "off" | Apply `202609290004_product_embeddings.sql`, then press **Update search index**. |
| Photo search panel says "off", or photos never match | Apply `202610060002_product_image_embeddings.sql`, then **Update search index**. Only products with photos can be found by photo; `candidate_scores.photo.error` on a run says why a lookup failed. |
| Stuck at "authenticated" after a restart | The gateway restarts its browser automatically after 2 minutes (up to 3 times); if the admin then says to relink, Unlink number and scan again. |
| A page says "Apply the database migration … to switch them on" | Apply that file from `supabase/migrations/` in the SQL Editor (section 1); the page switches on by itself. |
| Replies turned plain and rule-based; runs show `HTTP 403: INSUFFICIENT_BALANCE` (or 401) | The account behind `AI_BASE_URL` is out of credit or its key is wrong (the errors are in `agent_runs.candidate_scores.attempts`). Top it up, or remove `AI_BASE_URL` in Vercel and redeploy so replies use the Gemini keys. |
| The bot won't say where a customer's order is | It only knows orders made in that chat. About any other it alerts you and tells the customer the team will reply; answer them there. |
| The bot hands buyers to you instead of taking the order | **Shop info → Orders in the chat** isn't ticked or has no account numbers, or one of the three files for orders isn't applied (section 1). |
| A customer has paid only a part, or the wrong amount was written down | Write what has arrived: the courier collects the rest, and the customer is told so. Correct it later with **Change what they have paid** on the order's page. |
| A customer wants another size after paying | The order's page shows what they wrote. Use **Change the size** under Pieces, or **Change this** under Send to for the address. Once it is settled in the chat instead, press **I have answered them**. |
| Under **Orders**, a step says "The customer wasn't told" | The step itself is saved. "This website can't reach the bot yet" means that `GATEWAY_BASE_URL` or `GATEWAY_ADMIN_TOKEN` is missing in Vercel. The button below it opens WhatsApp with the message written. |
| A piece is on the shelf, but the website and the bot call it sold out | It may be set aside for an order: **Admin → Inventory** says how many are. Mark the orders you sent as **Dispatched**, and cancel those that won't be sent. |
| Stock or prices don't follow Candela | **Admin → Candela** says when the shop PC last reported. If that was long ago and the PC is on, look in its log (section 7). |
| Sign-in says "not allowed to use the admin console" | Only the `ADMIN_EMAIL` account signs in. If that is the account you used, re-run `pnpm create-admin` (section 1) to mark it as the owner again. Old staff accounts can't sign in any more: delete them in Supabase → Authentication. |

## 6. Security and privacy

- Use a dedicated WhatsApp number with no irreplaceable history.
- The repository is public: keys and secrets live only in Vercel and Railway variables and in git-ignored `.env*` files, never in code or docs.
- Only the owner signs in to the admin (the `ADMIN_EMAIL` account). Staff accounts from before are refused there, but until you delete them in Supabase → Authentication they can still sign in to the database directly and reach what staff could: orders, the customers who ordered, and product photos. Changing the password under **Account** stops sign-ins with the old one, but a session already open keeps working until its token expires, within the hour.
- Rotate `GATEWAY_HMAC_SECRET` and `GATEWAY_ADMIN_TOKEN` together (update Vercel and Railway, redeploy both).
- Customer photos are deleted after 30 days by `/api/cron/cleanup-media`, payment screenshots included; message text stays, and so does what the bot read in a screenshot (amount, reference), in the order's history.
- Orders keep the name, phone number and address until you delete the customer's data: on their conversation page, Privacy → Delete customer data, once none of their orders is open.
- The account numbers are in the private `shop-config` bucket. Only the admin shows them, and only code sends them, with an order's total: they are neither on the website nor given to the AI.
- Logs never contain image bytes, keys, signed URLs or full phone numbers.
- Review Pakistan's data-protection obligations and your own retention policy before real customer use.

## 7. Stock and prices from Candela (shop PC)

The program in `tools/candela-sync` runs on the PC with Candela, without a window. Every minute it reads the items in Candela and sends the website those whose stock or price changed; once a day it sends all of them. It only reads Candela, and nothing has to be installed for it: Windows 10 and 11 have what it needs.

**Setting it up**

1. Apply `202612260001_pos_items.sql` (section 1). Set `POS_SYNC_SECRET` for the website and redeploy. This makes a new one: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Put the three files of `tools/candela-sync` in one folder on the shop PC, in the Windows account the till is used in, and open `install.cmd`.
3. It shows the ten items with the most pieces. Compare the stock and **Customer pays** with the till before you answer `y`.
4. Type the website's address: one that opens in the browser of that PC. In the same network, type it in full with the port, e.g. `http://192.168.1.20:3000`; `localhost` is always the computer itself. Then copy the key (`POS_SYNC_SECRET`) and press Enter: it is taken from the clipboard and kept locked to that Windows account.
5. It sends everything once and ends with **Done**.

Nobody has to type the address and the key if they are in a file `website.txt` next to `install.cmd`: the address on the first line, the key on the second. The installer deletes that file when it is done.

From then on Windows starts it within 5 minutes after someone signs in, and again if it ever stops. For a new address or key, open `install.cmd` again: that is all it takes when the website moves. `remove.cmd` takes it off the PC; the website keeps the last stock and prices it got.

**What the website takes over**

- Stock and prices of every code it knows (**Admin → Products**: the product's code, or a size's own). Names, photos and sizes stay as they are, except the size of a last piece (below).
- New stock: a code that no product here has becomes a product, for sale at once (below).
- What is typed in the admin for these products is replaced at the next report, within 5 minutes. Change it in Candela instead.
- Customers see the price they pay at the till: after the discount, or the full price without one. No percentage and no crossed-out price: a "was" price typed in the admin goes at the next report. When a discount ends in Candela, the full price is back.
- A discount counts when it runs now, for everyone, all day and every day. For one that is only for some customers, days or hours, the website shows the full price.
- Candela's own stock report shows a wrong discounted price for items whose discount is of another kind (rupees or percent) than the discount list they are in. The program reads each item's own discount.
- Orders from the chat: ring them up in Candela when you mark them as **Dispatched**. Until then the website subtracts their pieces by itself. Rung up earlier, a piece is subtracted twice for that time; never rung up, it is for sale again with the next report. When a parcel comes back, book the return in Candela too, or the next report takes its pieces off again.
- Below zero in Candela counts as none left. An item without a price in Candela keeps the website's. If one code in Candela stands for several sizes here, only "none left" is taken over: which size was sold is for a person to say.

**New stock**

What is in stock in Candela and has no product here goes on the website by itself, with the report that brings it. The name, the price and the stock are Candela's, and it is filed where the shop has the other products of that group. When Candela's name ends with the size, e.g. `(40)`, the codes of one product become one product, and a new size goes into the product that is here. Otherwise the size is "Ask us" until you enter the real ones.

- It has no photo yet, so customers see a drawing and the bot answers in words. **Workers' photo page** lists it, the ones with most pieces first.
- To keep one off the website, archive it: it stays away, also when new pieces arrive, until you restore it. One that was deleted comes back while Candela has it in stock.
- A name that is corrected in Candela later doesn't come over. Change it on the product's page.
- Some wait for a person, in the list **Missing** (below): those without a name or a price in Candela, those whose code is a product here with sizes that follow other codes, and those that are still a draft without sizes.

**The size of a last piece**

Candela has no sizes, so a product without recorded ones says "Ask us". When one piece of it is left, a worker can note its size: **Products → Workers' photo page**, tab **Sizes**. From then on customers are offered that size only.

- Sold at the till: the product is sold out with the next report.
- New pieces arrive: the next report removes the noted size, and all of them are "Ask us" again. An old size never comes back by itself. For this, "Ask us" stays in the list on the product's page with 0: don't remove it there, or new pieces count as the noted size.
- A worker can undo it while the piece is there. Once a customer has ordered it, only you can change it (the product's page), because the customer has to be told.
- Nobody can notice one case: the piece is sold and another one arrives between two reports, or while the shop PC is off. Candela still says 1, and the old size stays until a worker undoes it.

**Is it working?** The menu shows it next to **Candela** on every admin page, with the time of the last update, and **Today** in its first line. On a phone, the top bar shows a warning sign when something is wrong. It looks again every minute.

| It says | What it means |
| --- | --- |
| Candela connected | Reports come in. |
| Candela paused | No report for 15 minutes or more, outside the hours in **Shop info**. Normal. |
| No updates from Candela | No report for 15 minutes or more while the shop was open: the shop PC is off, signed out or offline, or the program there can't read Candela. The website can't tell which; the program's log can. |
| Candela's key is wrong | The shop PC signs with another key than `POS_SYNC_SECRET`. Open `install.cmd` there again. |
| The website's Candela key is missing | Set `POS_SYNC_SECRET` and redeploy. |
| Candela's reports can't be read, or can't be saved | The program there is older than the website, or the database didn't answer. |
| New products can't be added | Stock and prices are saved, the new products aren't yet. The next report tries again. |

**Admin → Candela** shows what is still missing before the first report. After it: when the shop PC last reported, when that last changed something, and what a person has to look at.

- **Missing**: in stock in Candela, but it couldn't go online by itself. Once Candela has the name and the price, it does, with the next report. **Add** makes a draft with what Candela knows, for you to complete and publish; **Add all as drafts** does the whole list. Customers don't see drafts.
- **Stock differs**: one code in Candela for several sizes here. Set those sizes by hand.
- **Price differs**: the sizes of one product have different prices in Candela, or Candela has no price.

**Today** counts them. With the PC off the website keeps the stock and prices it has.

**The log** is `%LOCALAPPDATA%\candela-sync\log.txt` on the shop PC. A problem is in it once, and "Works." when it is over; whatever changed in between is sent then.

| In the log | Action |
| --- | --- |
| The website can't be reached | Nothing, unless it lasts: then check the internet and the address. |
| The website refuses the key | `POS_SYNC_SECRET` was changed: open `install.cmd` again with the new one. |
| The website can't take it | The reason follows, e.g. the migration that has to be applied. |
| Candela can't be read | Candela's database isn't running. Restart the PC. |
| Candela shows … items, and had … before | More than half of the items are gone, so nothing was sent. Is it the right database? If the items really are gone: open `install.cmd` again. |
| In stock, but not on the website yet | The first 50 of the codes under **Missing** in **Admin → Candela**, once a day. |

**The endpoint**, `POST /api/pos/stock`, is signed like the gateway's (section 2) but with `POS_SYNC_SECRET`, 256 KB max:

- Body: `{ "readAt": "2026-12-26T15:00:00+05:00", "items": [{ "code": "HZ602", "name": "Linen shirt", "category": "Shirts", "quantity": 3, "retailPrice": 2990, "discountedPrice": 2240 }] }`, up to 500 items. Only `code` and `quantity` are required. An empty list says the shop PC is there and nothing changed.
- The numbers are the till's own, never differences. A report that arrives twice changes nothing, and one that arrives late never replaces a newer reading.
- The answer lists what was `refused`, the till's codes that still no size here has (`unmatched`), and what still differs: `stockDiffers` (one till code for several sizes here) and `priceDiffers` (the sizes of one product have different prices at the till: the dearest one in stock is shown).
