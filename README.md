# Huzaifa WhatsApp Catalog Agent

A WhatsApp shopping assistant for a clothing shop. Customers message a dedicated WhatsApp number in English, Urdu or Roman Urdu (text, voice notes, product photos or videos); the bot finds matching products, answers with live PKR prices and per-size availability from Supabase, and quotes the shop's delivery charges. Switched on under **Shop info**, it also takes the order in the chat: it asks for the name and address, sends the total with the shop's account numbers, and passes the payment screenshot on to the owner, who checks that the money arrived and dispatches the parcel from the admin. Otherwise it confirms the item and size and hands the customer to the owner, who confirms the order in that chat. Customers can ask for a person at any time; the owner is alerted on WhatsApp and the bot steps back as soon as the owner replies.

Gemini writes the words. Prices, sizes, stock and an order's total are always rendered from the database, never written by the model, and the model never sees the account numbers.

## Workspace

- `apps/web` — Next.js (Vercel): the catalog website, admin console, signed gateway API, agent brain, catalog import CLI
- `apps/gateway` — Fastify + `whatsapp-web.js` (Railway): WhatsApp session, per-chat queue, retries, delivery reports
- `packages/contracts` — shared Zod contracts between gateway and brain
- `supabase/migrations` — schema, search, RLS, handoff, order and meaning-search (pgvector) functions, plus files for removed features (landing pages, drops, influencers) that nothing uses any more
- `docs/runbook.md` — setup, deployment and recovery

## Requirements

- Node.js 22+ and pnpm 10.34+
- A Supabase project
- A Gemini API key (optional: without it the bot falls back to keyword rules)
- Railway (always-on, persistent volume) for the gateway; Vercel for the web app
- A dedicated WhatsApp number that is not your personal or support number

## Local setup

```powershell
pnpm install
Copy-Item apps/web/.env.example apps/web/.env.local
Copy-Item apps/gateway/.env.example apps/gateway/.env
# fill both files; GATEWAY_HMAC_SECRET and GATEWAY_ADMIN_TOKEN must match in both
pnpm --filter @huzaifa/web create-admin     # needs ADMIN_PASSWORD in the environment
pnpm --filter @huzaifa/web dev              # http://localhost:3000/admin
pnpm --filter @huzaifa/gateway dev          # http://localhost:3001, QR at /admin/whatsapp
```

### Without a hosted Supabase

Docker and the Supabase CLI give you the whole backend on this machine, with a demo shop (drawn product pictures, sizes and stock, shop settings):

```powershell
npx supabase@3.5.0 start -x realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npx supabase@3.5.0 status -o env        # ANON_KEY and SERVICE_ROLE_KEY for the file below
```

Put these in `apps/web/.env.development.local` (it overrides `.env.local` for `next dev` only; delete it to go back): `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:15421`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL=admin@huzaifa.test`, `DEV_ADMIN_PASSWORD=<anything>`, `GATEWAY_BASE_URL=http://127.0.0.1:3001`. Then:

```powershell
pnpm --filter @huzaifa/web seed:demo            # add --reset to start over; refuses to run against a hosted project
```

## Catalog website

The website is one catalog page (`/`): every live product, with category tabs, search, filters (category, size, season, kids or adults, colour, price, in stock, sale) and sorting, plus product pages with photos, colours, sizes and size guide, and help pages. There is no bag or checkout: buying happens on WhatsApp. It comes in a light look (`#DBDBDB`) and a dark one, like the admin: the visitor's device decides until they use the switch in the header, on a phone in the menu.

- **Ordering in one tap:** the customer picks a size on a product's page and presses **Order size L on WhatsApp**. WhatsApp opens a chat with the bot's number with the order already written (name, size with its inches, their own chest if they entered it, code, price, link); they only press send. The bot answers it by code, with or without the AI: it takes the order, or tells the team where the shop doesn't take orders in the chat. "Not sure" of the size: the bot works it out from the size guide by the chest they entered, or asks for it. A smaller link asks a question about the piece instead. Without a number in **Admin → Website**, the buttons are hidden.
- **Sizes** are the biggest thing on the page after the photo: the size guide's chart for that kind of piece, a row per size to tap, or plain sizes where the guide has none for it (jeans by number, kids' ages). Sold-out ones are struck out. A piece whose sizes aren't recorded offers the usual ones, and the team checks the one picked.
- **Exact chest:** pieces sized by the chest have an optional box for it, marked as recommended. It takes inches or centimetres, says which size that is in the chart and offers to pick it. The order goes on without it. A size on a card opens the page with it picked (`/product/<code>?size=L`).
- **Finding a size:** a size in the filter or the search ("hoodie l", "jeans 32", "kids 10y", "10 saal") lists the pieces known to be in stock in it first, then those whose sizes aren't recorded but that may come in it. A line above the list says how many the team still has to check.
- **Links in the bot's replies:** once `APP_BASE_URL` is the website's public address, every product card the bot sends ends with the page to order it on (with the customer's size picked, once the bot knows it), an answer about a size ends with that page too, its suggestions link their products, and it sends the catalog or one category's page when asked for the website. The bot ignores a `localhost` or private address, so a laptop setup never sends customers dead links. Without the address the bot links nothing and works the same otherwise.
- **Variants:** each product is one colour with its sizes and stock. Products with the same *colour group* link to each other as colours of one design.
- **Prices and stock** come from the database, refreshed within a minute. Customers see a size as in stock, nearly gone or sold out, never the count. Pieces of an order that is paid for in the chat are taken off it until they are dispatched.
- Sale prices, featured products and colour groups need migration `202612020001_storefront.sql`; until then the catalog shows everything without them.
- The announcement bar, front-page text, the bot's WhatsApp number, contact links and size guide are under **Admin → Website**; policies and delivery charges come from **Shop info**.
- Search uses the bot's vocabulary, so "laal kurta" finds red kurtas.
- Old addresses (`/shop`, `/checkout`, `/track`, `/saved`, `/collections/…`, `/order/…`, `/r/…`) redirect to the catalog.

## Adding many products at once

In the browser: **Admin → Import** takes a CSV or pasted product lines with photos, shows what would change, then imports (**Products → Export** gives a CSV it reads back). From a WhatsApp chat export, use the command line:

The shop sends each product on WhatsApp: its photos, with one line as the first photo's caption, `K12 | 3500 | S2 M3 L1 | lawn, 3 piece` (**code** | **price** | **sizes with how many of each** | anything else). Everything else (name, category, colour, fabric, tags, description) is read from the main photo by Gemini, unless the line already says it. A short guide to send the shop owner is in `docs/catalog/client-guide.md`.

1. On the phone (an up-to-date WhatsApp, with the photos downloaded), open the shop's chat → ⋮ → More → Export chat → **Include media**, and get the `.zip` onto this computer. Android and iPhone exports both work.
2. Put the `.zip` in a folder `catalog/` in the repo root (git ignores it); it's unpacked there. Photos go to the code in their caption, along with the photos sent with them, or to the line sent next to them. Only the shop's messages count (whoever sends the product lines): your own questions, forwards and photos in that chat are skipped.

   Instead of a chat, `catalog/` can hold a sheet as CSV (start from `docs/catalog/products-template.csv`; columns `code, price, sizes`, optionally `name, category, colour, fabric, notes`) or a `products.txt` with one line per product, with the photos named by code (`K12-1.jpg`, `K12-2.jpg`; the `-1` one is the main photo) or in a folder per code (`K12/…`). Sizes are written like `S2 M3 L1`, `Free 5` or `32-2 34-1`.
3. Check it without changing anything:
   ```powershell
   pnpm import:products ./catalog --dry-run
   ```
   It lists each product with its photos, what the AI will fill and any problems, and writes `import-preview.html` next to the chat or sheet: open it to see every product with its photos, and the photos nothing used.
4. Import and put complete products live:
   ```powershell
   pnpm import:products ./catalog --publish
   ```
   Products missing something stay drafts and the report says what. Live products are added to meaning and photo search straight away.

Re-running is safe, so the next batch is just a new export of the same chat. Products match by code (`K 12` is `K12`), and a record of each import (one small JSON per code in the private `shop-config` bucket) means a photo is uploaded once: one you remove in the admin stays removed, and a run that stopped halfway finishes the rest. From a chat, the latest line per code wins (a stock update is the same code with new counts), and a product already in the shop only takes a line it hasn't had before. For a product made in the admin, only a line sent after its last edit counts.

## How a reply is made

1. **Gateway** waits ~2.5 s to merge a burst of messages from one chat, shows "typing…", and forwards one turn. It also watches its own WhatsApp session (restarts a hung or crashed browser, notices when messages stop arriving), keeps a reply for about four minutes while WhatsApp reconnects and sends it then, and answers messages that came in while it was down (not at night, not from before the number was linked), with an apology for the wait.
   **Voice notes:** Gemini writes each one down as it comes in (`/api/gateway/voice`, up to 3 MB, about 15 minutes; Urdu in Latin letters), and its words are answered like typed ones; the agent and the team are told that they were said. The sound isn't stored.
   **Videos:** the gateway's own browser takes six moments of a video (up to 16 MB) and sends them on as one picture, which is then treated like a customer's photo. When it shows several pieces and the customer didn't say which one, code asks that first. The answer ("doosri wali", "hoodie wali") is that piece: the one whose card was sent, or else the closest ones are shown while the team finds out which it is.
   **What doesn't open** (a seen-once photo, an expired file) or can't be made out is never guessed at: the customer hears so, with what to send instead, and the team is asked to look or listen on the bot's phone. GIFs, stickers and documents get no answer.
2. **Quick checks (no AI):** duplicate, paused chat, spam limit, "human/call" requests.
3. **Memory:** last ~16 messages (customer, bot and owner), a running summary, the customer's name/city/language, products already shown.
4. **Search (no AI):** colour, garment, size and budget are read from the words (English, Roman Urdu, Urdu; laal = red, kameez = shirt…); results are split into exact matches and honest alternatives. A product code (`code HZ101-MAR` from the website's chat button, `#K12`, a product page link) names exactly that product: it is listed first, its card is sent even if it was just sent, and the agent may not swap it for another. A code made only of digits (a till's item number like `2001`) counts only after "code", "sku" or "#", in a product page link, or as the whole message, so budgets and prices ("3000 tak", "2,500") are never read as codes. Colours of one design (same colour group, or the same code before the colour like `HZ602-BLA` / `HZ602-IVO`) count as one piece: the agent sees one line per design with its other colours in stock. A shared name alone doesn't group them: different designs often share a plain name.
5. **Meaning search:** words the vocabulary doesn't know ("chadar", "burqa", "pishwas", misspellings) are embedded with Gemini and matched against product embeddings in the database (pgvector); the closest items are offered as guesses.
   **Photo search:** a customer's photo is embedded with Gemini's image model and matched against the shop's product photos (pgvector); the closest few go to the agent with their shop photos attached, so it compares them by eye before calling anything the same item. Matches are ranked by how alike the pictures are. When the caption names the item, colour or other details ("ye maroon kurta hai?"), more matches are fetched; among about equally alike ones those fitting the words come first, and other kinds of item are left out, but never the closest match. Something asked for along with it ("iske saath dupatta hai?") isn't taken as the item in the photo. "Ye", a price, a size or an order sent with a picture, or after one the team still has to look at, is about the piece in it, never one shown before it.
   **Orders from the website** skip the agent: code reads the piece and size from the message, takes the price and stock from the database, and goes on with the order (order desk, below) or, where the shop doesn't take orders in the chat, answers and alerts the team ("New order request from the website"). The answer and the alert carry the size's inches and the customer's own chest; when the chart gives that chest another size, the alert says so. A sold-out size gets the sizes in stock, a sold-out piece gets similar ones. "42" or "M" as the answer to a size question completes the order. The agent only answers what else the customer typed with it.
   **An order request with the team (code, `agent/order-request.ts`):** a piece and a size named in the chat are an order request at once, whichever came first: the team gets it, and the customer gets its state ("*Order status* ✅ request with the team ⏳ size being checked ▫️ confirmed in this chat"), never the size question again or a link to order it a second time. "Mera order?" answers with that state, a second message about it alerts the team again when it is urgent, and a change, a cancellation or one more piece goes to the team as such. The state only says what is recorded: nothing counts as confirmed before a person wrote.
   **In stock or not (code, `agent/stock.ts`):** the stock is read again for every message, so whether a piece can be had is said in the same reply, never left to the team: "stock mein hai", sold out (with similar pieces, and nobody is called in), or how many there are when they want more. "Just checked" is only added while the shop's till is reporting, or closed for the night. Only a size or colour that nobody recorded is left for the team to confirm; the alert says how many pieces there are to look for.
6. **Agent (Gemini):** writes 1–3 short messages in the customer's language and tone, can call search/product/browse tools (≤2 rounds, 30 s budget), and may ask for a person. It never takes an order itself: when a customer wants to buy, it settles the item and size and hands them over, to the order desk (below) or to the team (step 8), or, when the website's address is known, leads them to the piece's page to order it. The language to answer in is detected by code and pinned.
   **Size chart (code):** when a customer has to give their size for a piece that's in the size guide, the chart goes out once below that question, with a line that recommends adding their exact chest ("L, chest 42"). The agent only sees `[size chart]`, so it can't write measurements of its own. No order waits for the chest.
   **Order desk (code, `apps/web/src/orders`):** with **Shop info → Orders in the chat** switched on, code takes the order; the AI only reads what the rules can't make out. It lists the pieces, asks for what is missing of the name and address (the phone is their WhatsApp number unless they give another), sends the total with the delivery charge and the shop's account numbers, and asks for a screenshot of the payment. The screenshot is read for its amount, state, receiver and reference, and goes to the team with the order. Another amount, a payment that is still pending or a piece that somebody else paid for first is said to the team, not to the customer. The bot never says by itself that the money arrived, and never cancels, changes or refunds an order that is paid: that goes to the team, and so does cash on delivery. When an order can't be saved, the customer is handed to the team (step 8).
   **Pieces of an order** count as sold from the payment proof (or from an order with cash on delivery) until the parcel is dispatched, which takes them out of the stock. Until then they are subtracted wherever the stock is read, not from the count itself, which a till that reports its stock writes anew each time. An order nobody has touched for 14 days lets go of them.
7. **Fact check (code):** products appear only as `{{product:P1}}` / `{{size:P1:M}}` / `{{sizes:P1}}` tags and photo cards; names, prices and stock are filled from the database; typed prices, stock counts, untagged size claims, typed links (any web address; the whole sentence goes) and claims that an order is placed are rejected (one rewrite, then removed). Links come only from code: `{{order:P1}}` / `{{order:P1:L}}` (a piece's page, with the size picked) and `{{catalog}}` / `{{catalog:kurta}}` tags, offered only when the website's address is known, and the way to order at the end of each card. Cards name the colour ("*Cambric Straight Trouser (Black)*"), and one card per design lists the other colours in stock ("Aur colours: Ivory, White") unless the customer asks for particular colours or all of them. Pieces without a photo go out together in one text, numbered when no photo cards go with it: "2" then picks the second. When a customer asks to see cards again ("yehi dikha do"), they are sent again; a reply saying they were sent above is rejected. Asking for more, the website or a size chart isn't asking again. Right after a list of suggestions, "inki pics bhejo" shows the suggested pieces; "dobara bhejo" still means the cards.
   **Suggestions (code):** after one or two new cards, one short message lists up to three related pieces in stock (same category, shared style or fabric; never the card's own other colours, anything shown or named in the last two replies, or anything this reply names) with price and page link, then the card's category on the website. Below the card of the very piece they asked for, it lists two that are worn with it instead. After three cards only the category link comes. None on a turn that hands the customer to the team; it is the first message dropped when a turn has too many.
   **What goes together (code, `catalog/outfit.ts`):** a bottom for a top, a layer over both, for the same wearer and season, in stock, in their size where that is known, those with a photo of their own first. The website's product page shows the same row ("Goes well with it"). "Mehnga hai" gets a cheaper piece that does the same job, a bare hello or "kuch dikhao" a first look at pieces in season.
   **One thing more (code, `agent/offers.ts`):** once the team has an order request, the bot offers what goes with it, the same piece for the other child they mentioned, and what is missing for free delivery. "Jeans bhi", "pehla wala", "dono" or "6 saal bhi" adds it to the same request; only a size that is missing is asked for. Twice in a chat at most, never after a no, never to somebody who is upset.
8. **Handoff:** the owner gets a WhatsApp alert when a customer asks for a person, wants to buy where the bot doesn't take the order ("Wants to order: <item>, size <X>", with the product's name, code and price) or asks about an order what the bot can't answer (it knows only those made in the chat). When several pieces have the name they gave, the bot first asks which one, by its price; if that stays open, the alert lists them all under "They may mean:". A buyer is told the team will confirm the order in that chat. The bot keeps helping until the owner replies there, then steps back until "Resume bot".
9. **After the reply:** the conversation summary is refreshed in the background.

If Gemini is at its limit, overloaded or too slow, the message waits and gets its real answer once Gemini works again (`apps/web/src/agent/waiting.ts`; the gateway asks for it at `/api/gateway/waiting`), unless the owner replies first. What code answers by itself (orders, payments, sold-out pieces, asking for a person) goes out at once. Without a working key, rule-based replies take over (greetings, search with closest items, overview, and handing the rest to the owner).

`pnpm --filter @huzaifa/web eval` scores the agent on ~50 real-style messages (`apps/web/evals`), as if the website were live; `--rules` gives the rules-only baseline, `--no-semantic` skips meaning search, `--no-site` runs without the website, `--only=site-,colours-` runs only the cases whose ids start that way. Evals use your Gemini quota (about 50–90 requests a run).

## Checks

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Admin

- **Orders** — the orders from the chat by where they stand (new, to send, on the way, delivered, not paid yet, cancelled), with search and CSV export. An order's page shows the payment screenshots, what to do next and what the customer reads with it (payment received in full or in part, dispatched with the tracking ID, cancelled), what they asked to change since, the sizes and the address to correct, a label to copy for the courier, a private note and the history
- **Customers** — everyone who ordered in the chat: number, city, orders and what they spent; CSV export
- **Analytics** — sales by day or week, best sellers, categories, sizes, cities, how far orders get, and the stock on hand
- **Products** — search, filter and sort; create, edit, duplicate, add another colour, delete; bulk publish, price change, feature and delete; sale price, featured, images (direct-to-storage upload), sizes and stock, Gemini image suggestions, meaning-search index; CSV export
- **Inventory** — every size with quick stock edits, the pieces set aside for orders, low and sold-out filters, retail value
- **Import** — CSV or pasted lines plus photos, with a preview
- **Workers' photo page** (`/photos/<key>`, link under Products) — staff add photos and choose the product by name or code, without signing in. Under **Sizes** they note which size the last piece of a product has, where nobody recorded it (`apps/web/src/photos/sizes.ts`). The link only allows adding photos and undoing them within the hour, and noting those sizes and undoing that; making a new one stops the old one
- **Website** — announcement bar, front-page text, the bot's WhatsApp number for the order buttons, contact links and size guide
- **Conversations** — chats by what they need (needs reply, bot off, bot on), search, replies sent from the shop's number, ready sentences, a bot switch for each chat, private notes, follow-up, delete customer data
- **WhatsApp** — QR linking, connection status, restart/unlink, the admin number that gets the bot's alerts
- **Shop info** — delivery, payment, returns, hours, address, delivery charges, whether the bot takes orders and the account numbers for them, tone notes and real example chats the assistant learns its voice from

`whatsapp-web.js` is unofficial and can break or get a number banned. Use a dedicated number and keep the transport boundary (`apps/gateway/src/transport.ts`) so the gateway can move to the Meta Cloud API later.
