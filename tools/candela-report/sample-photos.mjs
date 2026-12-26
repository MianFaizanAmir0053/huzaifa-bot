// Stand-in pictures ("SAMPLE - photo coming soon") for products that have no photo yet, so they can go live in a test shop.
//
//   node tools/candela-report/sample-photos.mjs <sheet.csv> <output folder>
//
// Writes <code>-sample.jpg for each row and a copy of the sheet, ready for the import. They show words only, never a
// garment, so nobody can take one for the real item. Import them with AI off (GEMINI_API_KEY and AI_API_KEY blank).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [sheet, outDir] = process.argv.slice(2);
if (!sheet || !outDir) {
  console.error("Usage: node tools/candela-report/sample-photos.mjs <sheet.csv> <output folder>");
  process.exit(1);
}
// Next brings sharp for its image optimizer; resolve it from there.
const web = createRequire(join(resolve(dirname(fileURLToPath(import.meta.url)), "../../apps/web"), "package.json"));
const sharp = createRequire(web.resolve("next/package.json"))("sharp");

const cells = (line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((match) => (match[1] ?? match[2]).replaceAll('""', '"'));
const [header, ...rows] = readFileSync(sheet, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map(cells);
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function wrap(text, width) {
  const lines = [""];
  for (const word of text.split(" ")) {
    if (lines.at(-1) && `${lines.at(-1)} ${word}`.length > width) lines.push(word);
    else lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
  }
  return lines;
}

mkdirSync(outDir, { recursive: true });
copyFileSync(sheet, join(outDir, basename(sheet)));
for (const row of rows) {
  const code = row[header.indexOf("code")];
  const lines = wrap(row[header.indexOf("name")], 16);
  const text = (y, size, weight, fill, value) => `<text x="450" y="${y}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${escape(value)}</text>`;
  const top = 590 - (lines.length - 1) * 46;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#f1efea"/><rect x="40" y="40" width="820" height="1120" fill="none" stroke="#8a8578" stroke-width="4" stroke-dasharray="18 14"/><rect y="150" width="900" height="130" fill="#1f2933"/>${text(240, 76, 700, "#ffffff", "SAMPLE")}${lines.map((line, index) => text(top + index * 92, 78, 700, "#1f2933", line)).join("")}${text(870, 46, 400, "#5b564b", `Code ${code}`)}${text(1040, 52, 700, "#1f2933", "Photo coming soon")}</svg>`;
  writeFileSync(join(outDir, `${code}-sample.jpg`), await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer());
}
console.log(`${rows.length} sample pictures in ${outDir}`);
