// Candela's stock report (the .xls it exports is really Excel 2003 XML) -> the product sheet the import reads.
//
//   node tools/candela-report/convert.mjs "<STOCK REPORT.xls>" catalog/stock-report
//
// Writes products.csv (everything in stock) and first-batch.csv (the best-stocked products whose sizes are known).
// Candela leaves Size and Colour at "Default" here, and makes a code per size with the size in the name:
// "LEVI'S 511 BLACK (30)", "BDG HOODIE XL". Those become one product; each size keeps its own Candela code, so a later
// report or sync still finds it. A size that can't be read is written as UNKNOWN_SIZE, never guessed.
// The price is Retail Price. "Discounted Price" isn't used: many of its values are negative or wrong.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const UNKNOWN_SIZE = "Ask us";
const FIRST_BATCH = 20;

const [source, outDir] = process.argv.slice(2);
if (!source || !outDir) {
  console.error('Usage: node tools/candela-report/convert.mjs "<STOCK REPORT.xls>" <output folder>');
  process.exit(1);
}

const decode = (xml) =>
  xml
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

function readRows(xml) {
  if (!/<(?:ss:)?Workbook\b/.test(xml)) throw new Error("This isn't the XML .xls that Candela exports.");
  return [...xml.matchAll(/<(?:ss:)?Row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:ss:)?Row>)/g)].map(([, body = ""]) => {
    const cells = [];
    let column = 0;
    for (const [, attributes, inner = ""] of body.matchAll(/<(?:ss:)?Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:ss:)?Cell>)/g)) {
      const index = attributes.match(/ss:Index="(\d+)"/);
      if (index) column = Number(index[1]) - 1;
      cells[column] = decode(inner.match(/<(?:ss:)?Data\b[^>]*>([\s\S]*?)<\/(?:ss:)?Data>/)?.[1] ?? "");
      column += 1 + Number(attributes.match(/ss:MergeAcross="(\d+)"/)?.[1] ?? 0);
    }
    return Array.from(cells, (cell) => cell ?? "");
  });
}

const rows = readRows(readFileSync(source, "utf8"));
const headerAt = rows.findIndex((row) => row.includes("Product Code"));
if (headerAt === -1) throw new Error('No "Product Code" column found.');
const column = (name) => {
  const at = rows[headerAt].indexOf(name);
  if (at === -1) throw new Error(`No "${name}" column found.`);
  return at;
};
const at = { code: column("Product Code"), name: column("Product Name"), size: column("Size"), quantity: column("Quantity"), price: column("Retail Price") };

// Candela's group names, with its duplicates and typos folded together.
const CATEGORIES = {
  "(NONE)": "fleece", BELT: "belt", BOXER: "boxer", CAPS: "cap", CARGO: "cargo trouser", CASUAL: "casual shirt", CAUSAL: "casual shirt", "CASUAL SHIRT": "casual shirt",
  "COAT COLLER": "jacket", "COORD SET": "co-ord set", "COTTON PANTS": "pants", "COTTON/JEANS": "jeans", HOODIE: "hoodie", "HOODIES/ZIPPER": "hoodie", JACKET: "jacket",
  JEAN: "jeans", JEANS: "jeans", "MOCK NECK": "mock neck", "MOCK ZIPPER": "zipper", PANT: "pants", PANTS: "pants", POLO: "polo shirt", PUFFER: "puffer jacket",
  RUBGY: "rugby shirt", SENDO: "sando", SHIRT: "shirt", SHIRTS: "shirt", SHORTS: "shorts", SOCKS: "socks", SUIT: "suit", SWEAT: "sweatshirt", SWEATER: "sweater",
  "T SHIRT": "t-shirt", "TRACK SUIT": "tracksuit", TRACKSUIT: "tracksuit", TROUSER: "trouser", ZIPPER: "zipper",
};
// Items the till has in the wrong group, by code.
const RECATEGORISED = { UNDE01: "trouser" };
const GARMENT = /\b(?:SHIRTS?|HOODIES?|ZIPPERS?|JEANS?|JACKETS?|POLO|TROUSERS?|PANTS?|SHORTS?|TRACK ?SUITS?|SWEAT|SWEATERS?|BOXER|BELT|CAP|SOCKS|CARGO|SUIT|FLEECE|TR)\b/;

const items = [];
let group = "";
for (const row of rows.slice(headerAt + 1)) {
  if (row[0] && !row[at.code]) group = row[0].toUpperCase();
  else if (row[at.code]) {
    items.push({ code: row[at.code].toUpperCase(), rawName: row[at.name].toUpperCase(), candelaSize: row[at.size], group, quantity: Number(row[at.quantity]), price: Number(row[at.price]) });
  }
}

// The size at the end of a name, and the name without it. `certain` is false for a lone letter in brackets: "(L)" is
// also how this shop writes "ladies", so it only counts when the same item has other sizes too.
function splitSize(name) {
  const patterns = [
    [/\s*\(((?:2[4-9]|3\d|4\d|5\d))\)$/, true],
    [/\s*\(([SML]|X{1,3}L|[2-5]XL)\)$/, false],
    [/(?:\s*\(\d{3}\))?\s+(\d{1,2}(?:-\d{1,2})? ?Y)$/, true],
    [/\s+(\d{2}-\d{2})$/, true],
    [/\s+([SML]|X{1,3}L|[2-5]XL)$/, true],
  ];
  // "GUESS 18 M" is 18 months.
  if (/\s\d{1,2}\sM$/.test(name)) return { base: name.replace(/\s\d{1,2}\sM$/, ""), size: `${name.match(/(\d{1,2})\sM$/)[1]} months`, certain: true };
  for (const [pattern, certain] of patterns) {
    const match = name.match(pattern);
    if (match) return { base: name.replace(pattern, "").trim(), size: match[1].replace(/ (?=Y$)/, "").replace(/^2XL$/, "XXL").replace(/^3XL$/, "XXXL"), certain };
  }
  return { base: name, size: null, certain: false };
}

const families = new Map();
for (const item of items) {
  const own = item.candelaSize && !/^default$/i.test(item.candelaSize) ? { base: item.rawName, size: item.candelaSize, certain: true } : splitSize(item.rawName);
  Object.assign(item, own);
  const key = [CATEGORIES[item.group] ?? item.group, own.base.replace("HOODIES/", "HOODIE/"), item.price, own.size ? "sized" : item.code].join("|");
  families.set(key, [...(families.get(key) ?? []), item]);
}

const COLOURS = [[/\bD ?BLUE\b/, "Dark Blue"], [/\bMID ?BLUE\b/, "Mid Blue"], [/\bSKY ?BLUE\b/, "Sky Blue"], [/\bICE ?BLUE\b/, "Ice Blue"], [/\bSMOKE GREY\b/, "Smoke Grey"], [/\bINDIGO\b/, "Indigo"], [/\bBLACK\b/, "Black"], [/\bGREY\b/, "Grey"], [/\bGREEN\b/, "Green"], [/\bWHITE\b/, "White"], [/\bBLUE?\b/, "Blue"]];
const colourOf = (name) => COLOURS.find(([pattern]) => pattern.test(name.replace(/\bOFF WHITE\b/g, "")));
const titleCase = (text) => text.toLowerCase().replace(/(^|[\s/(&-])([a-z])/g, (_, before, letter) => before + letter.toUpperCase()).replace(/\b(?:Bdg|Bzb|Jka|Us|Usa|Txt|Ts|Exp|Org|Dkny|Og|Ea7|Hs|Fs|Imp|Nba)\b/g, (word) => word.toUpperCase());

const toProduct = (members, sized) => {
  const first = [...members].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))[0];
  const base = sized ? first.base : first.rawName;
  const category = RECATEGORISED[first.code] ?? CATEGORIES[first.group] ?? first.group.toLowerCase();
  const colour = colourOf(base);
  let name = titleCase(base.replace(/\bPLN\b/, "PLAIN").replace(/\bWH\b/, "WHITE").replace(/\bTR\b/, "TROUSER"));
  if (colour) name = name.replace(new RegExp(colour[0].source, "i"), colour[1]);
  if (!GARMENT.test(base)) name = `${name} ${titleCase(category)}`;
  // Sizes in years or months: say so in the name, which is all a suggestion shows.
  if (sized && members.every((item) => /(?:\dY|months)$/.test(item.size) || /^\d{2}-\d{2}$/.test(item.size)) && !/\bKIDS?\b/.test(base)) name = `Kids ${name}`;
  // Below zero means the till sold more than it had on record: nothing to offer.
  const sizes = members.map((item) => ({ label: sized ? item.size : UNKNOWN_SIZE, stock: Math.max(0, Math.trunc(item.quantity)), code: item.code }));
  const levis = base.match(/^LEVI'S (50\d|51\d)\b/);
  return { code: first.code, price: first.price, sizes, name, category, colour: colour?.[1] ?? "", group: levis && colour && sized ? `LEVIS-${levis[1]}` : "", stock: sizes.reduce((sum, size) => sum + size.stock, 0), sized };
};

const products = [];
for (const members of families.values()) {
  const distinct = new Set(members.map((item) => item.size));
  const sized = Boolean(members[0].size) && distinct.size === members.length && (members.some((item) => item.certain) || members.length > 1);
  if (sized) products.push(toProduct(members, true));
  else for (const item of members) products.push(toProduct([item], false));
}

const cell = (value) => (/[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value));
const COLUMNS = ["code", "price", "sizes", "name", "category", "colour", "colour_group"];
const toCsv = (list) =>
  `${[COLUMNS, ...list.map((p) => [p.code, p.price, `${p.sizes.map((size) => `${size.label}=${size.stock}:${size.code}`).join("|")}|`, p.name, p.category, p.colour, p.group])].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;

const inStock = products.filter((product) => product.stock > 0);
const firstBatch = inStock.filter((product) => product.sized).sort((a, b) => b.stock - a.stock).slice(0, FIRST_BATCH);
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "products.csv"), toCsv(inStock));
mkdirSync(join(outDir, "first-batch"), { recursive: true });
writeFileSync(join(outDir, "first-batch", "first-batch.csv"), toCsv(firstBatch));

const pieces = (list) => list.reduce((sum, product) => sum + product.stock, 0);
const known = inStock.filter((product) => product.sized);
console.log(`Candela rows: ${items.length}, pieces: ${items.reduce((sum, item) => sum + item.quantity, 0)} (${items.filter((item) => item.quantity < 0).length} rows below zero, ${items.filter((item) => item.quantity === 0).length} at zero)`);
console.log(`In stock: ${inStock.length} products, ${pieces(inStock)} pieces`);
console.log(`Sizes known: ${known.length} products, ${pieces(known)} pieces. Unknown: ${inStock.length - known.length} products, ${pieces(inStock) - pieces(known)} pieces`);
console.log(`First batch: ${firstBatch.length} products, ${pieces(firstBatch)} pieces`);
for (const product of firstBatch) console.log(`  ${product.code}  ${product.name}  Rs ${product.price}  ${product.sizes.map((size) => `${size.label}:${size.stock}`).join(" ")}`);
