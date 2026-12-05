// Fills a LOCAL Supabase with a demo shop: drawn product pictures, sizes, colours, customers, orders and store visits.
// Refuses to run against anything but localhost. Run from apps/web:
//   pnpm seed:demo            add the demo products (safe to repeat) and, the first time, demo orders
//   pnpm seed:demo --reset    remove everything the demo added, then add it again
// The admin account comes from ADMIN_EMAIL and DEV_ADMIN_PASSWORD in .env.development.local.

import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
// Next brings sharp for its image optimizer; resolve it from there.
const sharp = createRequire(require.resolve("next/package.json"))("sharp");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url)) {
  console.error("This only runs against a local Supabase (http://127.0.0.1:…). Nothing was changed.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const reset = process.argv.includes("--reset");

const must = async (promise, what) => {
  const { data, error } = await promise;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

// Same numbers every run.
let seed = 20261202;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const between = (min, max) => min + Math.floor(random() * (max - min + 1));

// ---- Pictures ------------------------------------------------------------------------------------------------------

const COLORS = {
  Maroon: "#7a1f34", "Bottle Green": "#1f4a3a", Navy: "#1f2b52", Black: "#202124", Ivory: "#efe6d2", Mustard: "#c8922b", "Dusty Pink": "#c98b94",
  Teal: "#1f6f74", Rust: "#a84e2c", Lilac: "#9d8bbf", White: "#f4f3ef", Charcoal: "#44474d", "Sky Blue": "#8fb4d4", Olive: "#6b7040", Peach: "#e5ab8c", Plum: "#5b2a52", Camel: "#b08a5b",
};

function shade(hex, amount) {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) + amount)));
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, "0")).join("")}`;
}
const luminance = (hex) => {
  const value = parseInt(hex.slice(1), 16);
  return (0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255;
};

const BACKDROPS = ["#e7e8f0", "#ece7e4", "#e4ebe8", "#eee9df", "#e6e3ec"];

// A printed fabric tile: the same motif on the garment and in its close-up.
function fabric(id, color, motif, thread) {
  const bright = luminance(color) > 0.62;
  const ink = thread ?? (bright ? shade(color, -70) : shade(color, 70));
  const tiles = {
    plain: "",
    booti: `<g fill="${ink}" opacity=".75"><circle cx="20" cy="20" r="3"/><path d="M20 8l3 7-3 3-3-3zM20 32l3-7-3-3-3 3zM8 20l7 3 3-3-3-3zM32 20l-7 3-3-3 3-3z"/><circle cx="45" cy="45" r="2"/></g>`,
    ajrak: `<g fill="none" stroke="${ink}" stroke-width="2" opacity=".8"><circle cx="30" cy="30" r="20"/><circle cx="30" cy="30" r="11"/><path d="M30 10v40M10 30h40M16 16l28 28M44 16L16 44"/></g><circle cx="30" cy="30" r="5" fill="${ink}"/><g fill="${ink}" opacity=".8"><circle cx="0" cy="0" r="6"/><circle cx="60" cy="0" r="6"/><circle cx="0" cy="60" r="6"/><circle cx="60" cy="60" r="6"/></g>`,
    floral: `<g fill="${ink}" opacity=".7"><path d="M18 22c-6-6-2-14 2-8 4-6 8 2 2 8 8-2 8 8 0 4 0 8-8 8-4 0-8 4-8-6 0-4z"/><path d="M46 46c-4-4-1-10 2-6 3-4 6 2 2 6 6-1 6 6 0 3 0 6-6 6-3 0-6 3-6-4-1-3z" opacity=".7"/><path d="M28 40q8-4 10-14" fill="none" stroke="${ink}" stroke-width="1.6"/></g>`,
    stripe: `<path d="M8 0v60M38 0v60" stroke="${ink}" stroke-width="2" opacity=".45"/><path d="M14 0v60" stroke="${ink}" stroke-width=".8" opacity=".5"/>`,
    check: `<path d="M0 15h60M0 45h60M15 0v60M45 0v60" stroke="${ink}" stroke-width="3" opacity=".3"/>`,
  };
  return { ink, def: `<pattern id="${id}" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="${color}"/>${tiles[motif] ?? ""}</pattern>` };
}

function folds(points, color) {
  const dark = shade(color, luminance(color) > 0.6 ? -34 : -22);
  const light = shade(color, 30);
  return points.map(([x1, y1, x2, y2], index) => `<path d="M${x1} ${y1}Q${(x1 + x2) / 2 + (index % 2 ? 14 : -14)} ${(y1 + y2) / 2} ${x2} ${y2}" stroke="${index % 3 ? dark : light}" stroke-width="${5 + (index % 3) * 3}" fill="none" opacity=".28" stroke-linecap="round"/>`).join("");
}

// Each garment is drawn on a 900 × 1200 canvas.
const GARMENTS = {
  kurta: (f, c, ink) => `
    <path d="M335 1010L350 1120L440 1120L448 1010M452 1010L460 1120L550 1120L565 1010Z" fill="${shade(c, -30)}" opacity=".9"/>
    <path d="M360 215C300 235 250 262 222 300L150 640L238 668L292 470L262 1020Q450 1062 638 1020L608 470L662 668L750 640L678 300C650 262 600 235 540 215Q450 268 360 215Z" fill="url(#${f})"/>
    ${folds([[300, 480, 290, 990], [370, 560, 350, 1010], [450, 620, 450, 1030], [540, 560, 556, 1010], [606, 490, 616, 980]], c)}
    <path d="M360 215Q450 268 540 215L522 206Q450 246 378 206Z" fill="${ink}" opacity=".85"/>
    <path d="M432 250L432 520L468 520L468 250" fill="${ink}" opacity=".24"/><path d="M450 256V510" stroke="${ink}" stroke-width="4" stroke-dasharray="2 22" stroke-linecap="round"/>
    <path d="M258 985Q450 1026 642 985L638 1020Q450 1062 262 1020Z" fill="${ink}" opacity=".55"/>
    <path d="M156 612L244 640L238 668L150 640ZM744 612L656 640L662 668L750 640Z" fill="${ink}" opacity=".55"/>`,
  suit: (f, c, ink, accent) => `
    <path d="M318 960L300 1130L420 1130L444 980M456 980L480 1130L600 1130L582 960Z" fill="${accent}"/>
    <path d="M365 215C312 232 262 258 236 296L158 600L240 630L300 460L268 985Q450 1030 632 985L600 460L660 630L742 600L664 296C638 258 588 232 535 215Q450 290 365 215Z" fill="url(#${f})"/>
    ${folds([[308, 470, 296, 960], [380, 560, 366, 985], [520, 560, 536, 985], [594, 480, 606, 950]], c)}
    <path d="M365 215Q450 290 535 215L548 236Q450 330 352 236Z" fill="${ink}" opacity=".8"/>
    <path d="M400 300Q450 440 500 300Q450 340 400 300Z" fill="${ink}" opacity=".35"/>
    <path d="M264 945Q450 990 636 945L632 985Q450 1030 268 985Z" fill="${ink}" opacity=".6"/>
    <path d="M300 225C240 420 250 700 214 1090L330 1104C352 760 348 470 392 250Z" fill="${accent}" opacity=".92"/>
    <path d="M318 240C268 440 280 720 246 1092M352 246C316 450 316 720 300 1098" stroke="${shade(accent, -26)}" stroke-width="5" fill="none" opacity=".5"/>
    <path d="M216 1062L333 1076L330 1104L214 1090Z" fill="${ink}" opacity=".7"/>`,
  abaya: (f, c, ink) => `
    <path d="M372 190C300 214 244 250 218 300L110 720L214 760L286 560L210 1120Q450 1166 690 1120L614 560L686 760L790 720L682 300C656 250 600 214 528 190Q450 236 372 190Z" fill="url(#${f})"/>
    ${folds([[290, 600, 240, 1100], [350, 520, 320, 1120], [420, 480, 410, 1136], [480, 480, 492, 1136], [550, 520, 580, 1120], [612, 600, 660, 1100]], c)}
    <path d="M450 224V1140" stroke="${ink}" stroke-width="4" opacity=".6"/>
    <path d="M410 214Q430 640 416 1138M490 214Q470 640 484 1138" stroke="${ink}" stroke-width="10" fill="none" opacity=".4"/>
    <path d="M118 688L222 728L214 760L110 720ZM782 688L678 728L686 760L790 720Z" fill="${ink}" opacity=".6"/>
    <path d="M372 190Q450 236 528 190L512 170Q450 206 388 170Z" fill="${shade(c, -18)}"/>`,
  mens: (f, c, ink) => `
    <path d="M330 900L300 1130L430 1130L448 940M452 940L470 1130L600 1130L570 900Z" fill="${shade(c, -18)}"/>
    <path d="M362 200C300 220 244 246 216 288L150 660L244 684L288 470L270 1000Q450 1036 630 1000L612 470L656 684L750 660L684 288C656 246 600 220 538 200L450 236Z" fill="url(#${f})"/>
    ${folds([[306, 480, 296, 970], [390, 620, 380, 1000], [510, 620, 520, 1000], [596, 480, 606, 970]], c)}
    <path d="M362 200L450 252L538 200L520 172Q450 196 380 172Z" fill="${shade(c, 16)}"/><path d="M380 172Q450 196 520 172L526 196Q450 226 374 196Z" fill="${shade(c, -16)}" opacity=".6"/>
    <path d="M426 246V560H474V246" fill="${shade(c, -10)}"/><g fill="${ink}"><circle cx="450" cy="300" r="6"/><circle cx="450" cy="370" r="6"/><circle cx="450" cy="440" r="6"/><circle cx="450" cy="510" r="6"/></g>
    <path d="M520 470h84v100q-42 20-84 0z" fill="none" stroke="${ink}" stroke-width="3" opacity=".5"/>
    <path d="M156 632L250 656L244 684L150 660ZM744 632L650 656L656 684L750 660Z" fill="${shade(c, -22)}"/>`,
  waistcoat: (f, c, ink) => `
    <path d="M366 190C330 206 300 220 286 244C296 330 270 420 244 480L262 960L440 1010L450 900L460 1010L638 960L656 480C630 420 604 330 614 244C600 220 570 206 534 190L450 470Z" fill="url(#${f})"/>
    <path d="M366 190L450 470L450 1004L440 1010L430 560Z" fill="${shade(c, -28)}" opacity=".7"/><path d="M534 190L450 470L470 560Z" fill="${shade(c, 18)}" opacity=".7"/>
    ${folds([[300, 520, 296, 940], [372, 600, 380, 980], [530, 600, 524, 980], [600, 520, 604, 940]], c)}
    <g fill="${ink}"><circle cx="450" cy="540" r="10"/><circle cx="450" cy="630" r="10"/><circle cx="450" cy="720" r="10"/><circle cx="450" cy="810" r="10"/></g>
    <path d="M300 720l110 22-6 24-110-22zM600 720l-110 22 6 24 110-22z" fill="${shade(c, -34)}"/><path d="M540 440l80 10-4 22-80-10z" fill="${ink}" opacity=".7"/>`,
  frock: (f, c, ink) => `
    <path d="M372 200C320 218 270 240 250 276L206 470L286 500L316 420L330 560C250 760 180 960 150 1090Q450 1170 750 1090C720 960 650 760 570 560L584 420L614 500L694 470L650 276C630 240 580 218 528 200Q450 262 372 200Z" fill="url(#${f})"/>
    ${folds([[350, 600, 210, 1080], [390, 610, 300, 1108], [430, 610, 400, 1122], [470, 610, 500, 1122], [510, 610, 600, 1108], [550, 600, 690, 1080]], c)}
    <path d="M328 540Q450 580 572 540L576 586Q450 626 324 586Z" fill="${ink}" opacity=".75"/>
    <path d="M372 200Q450 262 528 200L540 222Q450 300 360 222Z" fill="${ink}" opacity=".7"/>
    <path d="M160 1046Q450 1126 740 1046L750 1090Q450 1170 150 1090Z" fill="${ink}" opacity=".5"/>`,
  shawl: (f, c, ink) => `
    <path d="M230 160Q450 120 670 160L700 1060Q450 1010 200 1060Z" fill="url(#${f})"/>
    <path d="M230 160Q360 420 300 1046L200 1060Z" fill="${shade(c, -24)}" opacity=".5"/><path d="M670 160Q560 460 610 1046L700 1060Z" fill="${shade(c, 18)}" opacity=".4"/>
    ${folds([[300, 200, 320, 1010], [380, 190, 400, 1010], [470, 190, 460, 1010], [560, 200, 560, 1010]], c)}
    <path d="M228 190Q450 150 672 190L674 236Q450 196 226 236ZM204 960Q450 910 696 960L699 1010Q450 960 202 1010Z" fill="${ink}" opacity=".6"/>
    <path d="${Array.from({ length: 34 }, (_, index) => `M${204 + index * 15} ${1058 - Math.sin((index / 33) * Math.PI) * 46}v52`).join("")}" stroke="${ink}" stroke-width="4" opacity=".75"/>`,
  trouser: (f, c, ink) => `
    <path d="M300 190H600L640 1080Q560 1100 490 1080L450 480L410 1080Q340 1100 260 1080Z" fill="url(#${f})"/>
    <path d="M300 190H600L604 250H296Z" fill="${shade(c, -26)}"/>
    ${folds([[330, 280, 310, 1060], [400, 420, 380, 1060], [500, 420, 520, 1060], [570, 280, 590, 1060]], c)}
    <path d="M258 1030Q340 1052 412 1030L410 1080Q340 1100 260 1080ZM642 1030Q560 1052 488 1030L490 1080Q560 1100 640 1080Z" fill="${ink}" opacity=".6"/>`,
};

function pictureSvg({ garment, color, motif, accent, index }) {
  const base = COLORS[color];
  const { ink, def } = fabric("f", base, motif, accent ? COLORS[accent] : undefined);
  const backdrop = BACKDROPS[index % BACKDROPS.length];
  const second = accent ? COLORS[accent] : shade(base, luminance(base) > 0.5 ? -60 : 60);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200"><defs>${def}
    <radialGradient id="g" cx=".5" cy=".36" r=".8"><stop offset="0" stop-color="${shade(backdrop, 14)}"/><stop offset="1" stop-color="${shade(backdrop, -12)}"/></radialGradient>
    <linearGradient id="l" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>
    <filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter></defs>
    <rect width="900" height="1200" fill="url(#g)"/><ellipse cx="450" cy="1136" rx="270" ry="26" fill="#1a1d33" opacity=".22" filter="url(#s)"/>
    <path d="M450 96V150M450 150L300 214H600Z" stroke="#8a8c99" stroke-width="7" fill="none" stroke-linejoin="round"/><path d="M450 100a18 18 0 1 1 18-18" stroke="#8a8c99" stroke-width="7" fill="none" stroke-linecap="round"/>
    ${GARMENTS[garment]("f", base, ink, second)}
    <rect width="900" height="1200" fill="url(#l)" opacity=".5"/></svg>`;
}

function detailSvg({ color, motif, accent }) {
  const base = COLORS[color];
  const { ink, def } = fabric("f", base, motif, accent ? COLORS[accent] : undefined);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 450 600"><defs>${def.replace('width="60" height="60"', 'width="60" height="60" patternTransform="scale(1.9) rotate(8)"')}
    <linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
    <rect width="450" height="600" fill="url(#f)"/>${folds([[-20, 80, 470, 10], [-20, 240, 480, 130], [-20, 420, 480, 300], [-20, 600, 480, 470]], base).replaceAll("stroke-width", "data-w").replaceAll('data-w="5"', 'stroke-width="34"').replaceAll('data-w="8"', 'stroke-width="46"').replaceAll('data-w="11"', 'stroke-width="26"')}
    <path d="M0 520Q225 470 450 520V600H0Z" fill="${ink}" opacity=".5"/><rect width="450" height="600" fill="url(#l)"/></svg>`;
}

const webp = (svg) => sharp(Buffer.from(svg)).webp({ quality: 84 }).toBuffer();

// ---- Catalog -------------------------------------------------------------------------------------------------------

const ADULT = ["S", "M", "L", "XL"];
// [code, name, category, garment, fabric, motif, accent, price, was, sizes, tags, description, colours…]
const DESIGNS = [
  ["HZ101", "Booti Lawn Kurta", "kurta", "kurta", "lawn", "booti", "Mustard", 3450, 4200, ADULT, ["printed", "casual", "summer"], "Straight-cut lawn kurta with a hand-block booti print, a contrast placket and finished cuffs. Light enough for June.", ["Maroon", "Teal", "Navy"], true],
  ["HZ102", "Ajrak Cotton Kurta", "kurta", "kurta", "cotton", "ajrak", "Ivory", 4250, null, ADULT, ["ajrak", "block print", "casual"], "Cotton kurta in an ajrak repeat inspired by Sindhi block printing. Side slits, full sleeves, wooden buttons.", ["Navy", "Rust"], true],
  ["HZ201", "Three-Piece Embroidered Lawn Suit", "lawn suit", "suit", "lawn", "floral", "Ivory", 8950, 10500, ADULT, ["embroidered", "3 piece", "eid"], "Embroidered lawn shirt with a printed chiffon dupatta and dyed cambric trouser. Stitched and ready to wear.", ["Dusty Pink", "Bottle Green", "Lilac"], true],
  ["HZ202", "Chikankari Three-Piece", "lawn suit", "suit", "cotton net", "booti", "White", 11500, null, ADULT, ["chikankari", "formal", "3 piece"], "White-on-colour chikankari front with a cotton-net dupatta. Quiet enough for lunch, finished enough for a dholki.", ["Sky Blue", "Peach"], false],
  ["HZ301", "Nida Open Abaya", "abaya", "abaya", "nida", "plain", "Camel", 6900, null, ["52", "54", "56", "58"], ["open abaya", "everyday"], "Open-front nida abaya with piped edges and a matching belt. Falls straight, does not cling, does not crease on the commute.", ["Black", "Navy", "Plum"], true],
  ["HZ302", "Pleated Crepe Abaya", "abaya", "abaya", "crepe", "stripe", null, 8200, 9400, ["52", "54", "56", "58"], ["pleated", "occasion"], "Closed crepe abaya with fine vertical pleats and wide cuffs. Includes a plain chiffon hijab.", ["Charcoal", "Olive"], false],
  ["HZ401", "Wash & Wear Shalwar Kameez", "men's suit", "mens", "wash & wear", "plain", "Ivory", 5400, null, ["S", "M", "L", "XL", "XXL"], ["men", "office", "jummah"], "Two-piece wash & wear shalwar kameez with a band collar, hidden placket and one chest pocket. Dries overnight, needs no ironing.", ["White", "Charcoal", "Sky Blue"], true],
  ["HZ402", "Khaddar Kameez Shalwar", "men's suit", "mens", "khaddar", "check", null, 4950, 5800, ["S", "M", "L", "XL"], ["men", "winter"], "Hand-feel khaddar in a small check for winter. Straight shalwar, side pockets, coconut-shell buttons.", ["Camel", "Olive"], false],
  ["HZ403", "Jamawar Waistcoat", "waistcoat", "waistcoat", "jamawar", "floral", "Camel", 6200, null, ["S", "M", "L", "XL"], ["men", "wedding"], "Fully lined jamawar waistcoat with a welt pocket and fabric-covered buttons. Made for barat, worn at every Eid after.", ["Maroon", "Black"], true],
  ["HZ501", "Tiered Chiffon Maxi", "maxi", "frock", "chiffon", "floral", "Ivory", 12900, 14900, ["S", "M", "L"], ["formal", "wedding", "maxi"], "Floor-length chiffon maxi with a gathered waist and a printed border. Fully lined, concealed zip.", ["Plum", "Teal"], true],
  ["HZ502", "Girls' Gota Frock", "kids", "frock", "cotton silk", "booti", "Mustard", 3900, null, ["2-3Y", "4-5Y", "6-7Y", "8-9Y"], ["girls", "eid", "gota"], "Twirl-ready cotton-silk frock with gota at the waist and hem, and a soft cotton lining that does not itch.", ["Dusty Pink", "Mustard"], false],
  ["HZ601", "Woven Wool Shawl", "shawl", "shawl", "wool blend", "ajrak", "Ivory", 4600, null, ["Free"], ["winter", "shawl"], "Wool-blend shawl, two and a half yards, with woven borders and a knotted fringe.", ["Rust", "Bottle Green", "Charcoal"], false],
  ["HZ602", "Cambric Straight Trouser", "trouser", "trouser", "cambric", "plain", null, 1850, 2200, ["S", "M", "L", "XL"], ["basics"], "Ankle-length cambric trouser with a half-elastic waist and a stitched hem band. Goes under every kurta here.", ["White", "Black", "Ivory"], false],
];

async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.DEV_ADMIN_PASSWORD;
  if (!email || !password) return console.log("No DEV_ADMIN_PASSWORD set: skipped the admin account.");
  const { data: list } = await db.auth.admin.listUsers({ perPage: 200 });
  let user = list?.users.find((candidate) => candidate.email === email);
  if (user) await must(db.auth.admin.updateUserById(user.id, { password }), "admin password");
  else user = (await must(db.auth.admin.createUser({ email, password, email_confirm: true }), "admin user")).user;
  // The owner: new members default to staff. Before the staff-roles migration there is no role column (PGRST204).
  const owner = await db.from("admin_users").upsert({ user_id: user.id, role: "owner" });
  if (owner.error?.code === "PGRST204") await must(db.from("admin_users").upsert({ user_id: user.id }), "admin membership");
  else if (owner.error) throw new Error(`admin membership: ${owner.error.message}`);
  console.log(`Admin ready: ${email}`);
}

async function clearDemo() {
  await must(db.from("orders").delete().like("internal_note", "[demo]%"), "clear orders");
  await must(db.from("contacts").delete().like("whatsapp_chat_id", "demo-%"), "clear contacts");
  await must(db.from("store_events").delete().gt("id", 0), "clear events");
  const products = await must(db.from("products").select("id, product_images(storage_path)").like("sku", "HZ%"), "list products");
  const paths = products.flatMap((product) => product.product_images.map((image) => image.storage_path));
  if (paths.length) await db.storage.from("product-images").remove(paths);
  if (products.length) await must(db.from("products").delete().in("id", products.map((product) => product.id)), "clear products");
}

async function seedProducts() {
  let index = 0;
  let added = 0;
  for (const [code, name, category, garment, material, motif, accent, price, was, sizes, tags, description, colors, featured] of DESIGNS) {
    for (const [position, color] of colors.entries()) {
      index += 1;
      const sku = `${code}-${color.split(" ").map((word) => word.slice(0, 3)).join("").toUpperCase()}`;
      const { data: existing } = await db.from("products").select("id").eq("sku", sku).maybeSingle();
      if (existing) continue;
      const product = await must(
        db
          .from("products")
          .insert({
            sku, name, description, category, color, material, style_tags: tags, aliases: [], price_pkr: price, compare_at_price_pkr: was, status: "draft",
            featured: Boolean(featured) && position === 0, style_group: colors.length > 1 ? code : null,
            created_at: new Date(Date.now() - (120 - index * 2) * 86_400_000).toISOString(),
          })
          .select("id")
          .single(),
        `product ${sku}`,
      );
      const picture = { garment, color, motif, accent: accent === color ? null : accent, index };
      for (const [order, svg] of [pictureSvg(picture), detailSvg(picture)].entries()) {
        const path = `products/${product.id}/${randomUUID()}.webp`;
        await must(db.storage.from("product-images").upload(path, await webp(svg), { contentType: "image/webp", cacheControl: "31536000" }), `image ${sku}`);
        await must(db.from("product_images").insert({ product_id: product.id, storage_path: path, sort_order: order }), `image row ${sku}`);
      }
      await must(
        db.from("product_variants").insert(
          sizes.map((size, at) => ({
            product_id: product.id, size_label: size, normalized_size: size.toUpperCase().replace(/[-\s]+/g, ""),
            // A few sizes run low or out, so those states can be seen too.
            stock_qty: (index * 7 + at * 3) % 11 === 0 ? 0 : (index + at) % 6 === 0 ? 2 : 4 + ((index * 5 + at * 4) % 15),
          })),
        ),
        `sizes ${sku}`,
      );
      await must(db.from("products").update({ status: "active" }).eq("id", product.id), `publish ${sku}`);
      added += 1;
    }
  }
  console.log(`Products: ${added} added, ${index - added} already there.`);
}

const PEOPLE = ["Ayesha Khan", "Bilal Ahmed", "Fatima Noor", "Hamza Tariq", "Sana Iqbal", "Usman Ali", "Zainab Malik", "Hira Aslam", "Omar Farooq", "Mariam Shah", "Kashif Raza", "Nimra Javed", "Saad Qureshi", "Iqra Butt", "Danish Mirza", "Rabia Saleem", "Taha Siddiqui", "Amna Yousaf"];
const CITIES = ["Lahore", "Lahore", "Lahore", "Karachi", "Karachi", "Islamabad", "Gujranwala", "Faisalabad", "Multan", "Sialkot", "Rawalpindi"];

async function seedOrders() {
  const { count } = await db.from("orders").select("id", { count: "exact", head: true }).like("internal_note", "[demo]%");
  if (count) return console.log("Demo orders already there.");
  const products = await must(db.from("products").select("id, name, sku, price_pkr, product_variants(size_label, normalized_size)").like("sku", "HZ%"), "products");
  const people = PEOPLE.map((name, index) => ({ name, phone: `92300${String(4_410_000 + index * 137)}`, city: pick(CITIES), chat: null }));
  const now = Date.now();
  const orders = [];
  const items = [];
  const events = [];

  for (let day = 89; day >= 0; day -= 1) {
    const date = new Date(now - day * 86_400_000);
    const weekend = [0, 5, 6].includes(date.getUTCDay());
    const momentum = 1 + (89 - day) / 70;
    const visitors = Math.round((14 + between(0, 12)) * momentum * (weekend ? 1.4 : 1));
    const at = () => new Date(Math.min(now - 60_000, date.getTime() - between(0, 43_000_000))).toISOString();
    for (let visitor = 0; visitor < visitors; visitor += 1) {
      const session = randomUUID();
      const created_at = at();
      const add = (type, product) => events.push({ session_id: session, type, product_id: product?.id ?? null, created_at });
      add("visit");
      if (random() < 0.72) {
        for (let view = between(1, 4); view > 0; view -= 1) add("view_product", pick(products));
        if (random() < 0.28) {
          add("add_to_cart", pick(products));
          if (random() < 0.55) {
            add("begin_checkout");
            if (random() < 0.6) add("purchase");
          }
        }
      }
    }

    const sales = Math.max(0, Math.round((random() * 3.2 + (weekend ? 1 : 0)) * momentum * 0.7));
    for (let sale = 0; sale < sales; sale += 1) {
      const person = pick(people);
      const channel = random() < 0.35 + (89 - day) / 260 ? "web" : "whatsapp";
      if (channel === "whatsapp" && !person.chat) {
        const contact = await must(db.from("contacts").insert({ whatsapp_chat_id: `demo-${person.phone}@c.us`, customer_name: person.name, location: person.city, preferred_language: "roman_ur" }).select("id").single(), "contact");
        const conversation = await must(db.from("conversations").insert({ contact_id: contact.id }).select("id").single(), "conversation");
        person.chat = { contact: contact.id, conversation: conversation.id };
      }
      const id = randomUUID();
      const placed = at();
      const later = (hours) => new Date(Math.min(now, new Date(placed).getTime() + hours * 3_600_000)).toISOString();
      const roll = random();
      const status = roll < 0.08 ? "cancelled" : day > 6 ? "delivered" : day > 3 ? (roll < 0.6 ? "delivered" : "shipped") : day > 1 ? (roll < 0.55 ? "shipped" : "confirmed") : roll < 0.45 ? "confirmed" : "placed";
      const chosen = [...new Set(Array.from({ length: pick([1, 1, 1, 2, 2, 3]) }, () => pick(products)))];
      const lines = chosen.map((product, line) => {
        const variant = pick(product.product_variants);
        return { order_id: id, product_id: product.id, product_name: product.name, sku: product.sku, size_label: variant.size_label, normalized_size: variant.normalized_size, quantity: random() < 0.12 ? 2 : 1, unit_price_pkr: product.price_pkr, line_number: line + 1 };
      });
      const total = lines.reduce((sum, line) => sum + line.quantity * line.unit_price_pkr, 0);
      const reached = (step) => ["confirmed", "shipped", "delivered"].indexOf(status) >= ["confirmed", "shipped", "delivered"].indexOf(step) && status !== "placed" && status !== "cancelled";
      orders.push({
        id, channel, status, customer_name: person.name, phone: person.phone, city: person.city, address: `House ${between(1, 240)}, Street ${between(1, 30)}, Block ${pick(["A", "B", "C", "D"])}`,
        conversation_id: channel === "whatsapp" ? person.chat.conversation : null, contact_id: channel === "whatsapp" ? person.chat.contact : null,
        payment_method: channel === "web" ? (random() < 0.8 ? "cod" : "bank_transfer") : null, items_total_pkr: total, delivery_fee_pkr: total >= 8000 ? 0 : 250, internal_note: "[demo] seeded order",
        placed_at: placed, created_at: placed, confirmed_at: reached("confirmed") ? later(3) : null, shipped_at: reached("shipped") ? later(26) : null, delivered_at: reached("delivered") ? later(74) : null,
        cancelled_at: status === "cancelled" ? later(5) : null, cancel_reason: status === "cancelled" ? pick(["Customer changed their mind", "Couldn't reach the customer", "Out of stock"]) : null,
      });
      items.push(...lines);
    }
  }
  const chunks = (rows, size) => Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));
  for (const chunk of chunks(orders, 200)) await must(db.from("orders").insert(chunk), "orders");
  for (const chunk of chunks(items, 400)) await must(db.from("order_items").insert(chunk), "order items");
  for (const chunk of chunks(events, 900)) await must(db.from("store_events").insert(chunk), "events");
  console.log(`Orders: ${orders.length}. Store events: ${events.length}.`);
}

async function seedSettings() {
  const { data } = await db.storage.from("shop-config").download("settings.json");
  if (data) return console.log("Shop settings already there.");
  await db.storage.createBucket("shop-config", { public: false, fileSizeLimit: 262_144, allowedMimeTypes: ["application/json"] });
  const settings = {
    shopName: "Huzaifa Collection",
    about: "Stitched lawn, abayas and menswear from Gujranwala, made in small batches and checked by hand before they leave the shop.",
    address: "Main Bazaar, Satellite Town, Gujranwala",
    delivery: "We deliver across Pakistan in 3 to 5 working days by TCS or Leopards. You get a tracking number on WhatsApp when your parcel leaves.",
    payment: "Cash on delivery everywhere in Pakistan. Bank transfer if you prefer to pay first.",
    returns: "Exchange within 7 days if it's unworn with its tags. Message us a photo and your order number and we arrange the pickup.",
    deliveryFeePkr: 250,
    freeDeliveryFromPkr: 8000,
    storefront: {
      announcement: "Free delivery on orders from Rs 8,000",
      heroTitle: "Block print, made to be worn",
      heroText: "Stitched lawn, abayas and menswear from Gujranwala. Cash on delivery across Pakistan.",
      bankDetails: "Demo Bank · Account title: Huzaifa Collection · Account: 0000 0000 0000 (demo). Send the receipt on WhatsApp with your order number.",
      sizeGuide: "S: chest 36 in, length 38 in\nM: chest 39 in, length 39 in\nL: chest 42 in, length 40 in\nXL: chest 45 in, length 41 in\n\nBetween two sizes? Take the larger one: lawn softens but does not stretch.",
    },
  };
  await must(db.storage.from("shop-config").upload("settings.json", new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" }), { upsert: true, contentType: "application/json", cacheControl: "0" }), "settings");
  console.log("Shop settings added.");
}

await ensureAdmin();
if (reset) await clearDemo();
await seedProducts();
await seedOrders();
await seedSettings();
