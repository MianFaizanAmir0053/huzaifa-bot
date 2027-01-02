import { z } from "zod";
import type { CatalogItem } from "./search";
import { addLooks, clausesOf, contradicts, looksSaid, noLooks, wordsSaid, type Looks } from "./looks";
import { coloursSaid, fabricOf, isStopWord, tokenize } from "./vocabulary";
import { looksOf, readWords, termScore } from "./words";

// What the shop knows about its pieces and the till doesn't record: one line for a whole group ("Sweatshirts: fleece, round
// neck, no collar"), or for one piece. Written in /admin/facts, kept with the shop's settings (shop/settings.ts), and put on
// the pieces whenever the catalog is loaded, so a new piece of the group has it from its first minute.

export const MAX_FACTS = 200;
export const MAX_PICKED = 150;

const codes = z.array(z.string().trim().min(1).max(60)).max(MAX_PICKED).default([]);

export const ProductFactSchema = z.object({
  id: z.string().trim().min(1).max(40),
  // The group, in the words its names and kinds have ("zara hoodies"); a comma starts another group. May be empty when the
  // pieces are picked by hand.
  covers: z.string().trim().max(200).default(""),
  // What is true of every one of them.
  fact: z.string().trim().min(3).max(300),
  // Product codes: pieces that belong to it though their name doesn't say so, and pieces it isn't true of.
  also: codes,
  except: codes,
});
export type ProductFact = z.infer<typeof ProductFactSchema>;

// One line that can't be read costs that line, never the others.
export const ProductFactsSchema = z
  .array(z.unknown())
  .catch([])
  .default([])
  .transform((lines): ProductFact[] => lines.flatMap((line) => ProductFactSchema.safeParse(line).data ?? []).slice(0, MAX_FACTS));

const sameCode = (code: string) => code.trim().toLowerCase();

// The groups a line names. "All", "our" and "ki" say nothing.
const groupsIn = (covers: string): string[] => covers.split(/[,;،\n]+|\s+(?:and|aur|or|ya|اور|یا)\s+/iu).map((group) => group.trim()).filter((group) => tokenize(group).some((token) => !isStopWord(token)));

export type Covered<T> = {
  pieces: T[];
  // Groups that no piece belongs to, as written, and the word that none has, where one is to blame.
  none: { group: string; word?: string }[];
};

const AS_WRITTEN = { asWritten: true };

// The pieces a line is about: those that have every word of a group, by what the till and the shop wrote of them, never by
// what the AI saw in a photo or by another line. Words are read as written: a guess at a typo could pick other pieces.
export function coveredBy<T extends CatalogItem>(items: readonly T[], line: Pick<ProductFact, "covers"> & Partial<Pick<ProductFact, "also" | "except">>): Covered<T> {
  const plain = plainOf(items);
  const found = new Set<number>();
  const none: Covered<T>["none"] = [];
  for (const group of groupsIn(line.covers)) {
    const { terms } = readWords(plain, group, AS_WRITTEN);
    const fits = plain.flatMap((item, at) => (terms.length && terms.every((term) => termScore(item, term, AS_WRITTEN) > 0) ? [at] : []));
    for (const at of fits) found.add(at);
    if (!fits.length) {
      const missing = terms.find((term) => !plain.some((item) => termScore(item, term, AS_WRITTEN) > 0));
      none.push({ group, ...(missing ? { word: "typed" in missing ? missing.typed : missing.value } : {}) });
    }
  }
  const also = new Set(line.also?.map(sameCode));
  const except = new Set(line.except?.map(sameCode));
  return { pieces: items.filter((item, at) => !except.has(sameCode(item.sku)) && (found.has(at) || also.has(sameCode(item.sku)))), none };
}

const plains = new WeakMap<readonly CatalogItem[], CatalogItem[]>();
function plainOf(items: readonly CatalogItem[]): CatalogItem[] {
  const cached = plains.get(items);
  if (cached) return cached;
  const plain = items.map((item) => ({ ...item, aiText: "", facts: undefined }));
  plains.set(items, plain);
  return plain;
}

const fabricsIn = (text: string) => new Set(tokenize(text).flatMap((token) => fabricOf(token) ?? []));

// The part of a line that is true of this piece: all of it, or what is left without the things the piece itself, or a line
// about fewer pieces, says otherwise.
function partFor(fact: string, known: Looks, fabric: ReadonlySet<string>): string {
  const clashes = (text: string) => {
    const named = fabricsIn(text);
    return contradicts(known, looksSaid(text)) || (fabric.size > 0 && named.size > 0 && ![...named].some((one) => fabric.has(one)));
  };
  return clashes(fact) ? clausesOf(fact).filter((clause) => !clashes(clause)).join(", ") : fact;
}

// The catalog with every line on the pieces it covers. A line about that one piece comes first, then what its name and
// description say, then the line about the fewest pieces. The same array when no line covers anything.
export function withFacts<T extends CatalogItem>(items: readonly T[], lines: readonly ProductFact[]): readonly T[] {
  if (!lines.length) return items;
  const byPiece = new Map<T, { fact: string; among: number }[]>();
  for (const line of lines) {
    const { pieces } = coveredBy(items, line);
    for (const piece of pieces) byPiece.set(piece, [...(byPiece.get(piece) ?? []), { fact: line.fact, among: pieces.length }]);
  }
  if (!byPiece.size) return items;
  return items.map((item) => {
    const said = byPiece.get(item);
    if (!said) return item;
    let known = noLooks();
    let fabric = new Set<string>();
    const facts: string[] = [];
    const sorted = said.sort((a, b) => a.among - b.among);
    for (const [at, { fact, among }] of sorted.entries()) {
      if (among > 1 && (at === 0 || sorted[at - 1]!.among === 1)) {
        known = addLooks(known, looksOf(item));
        if (!fabric.size) fabric = fabricsIn(item.material ?? "");
      }
      const part = partFor(fact, known, fabric);
      if (!part || facts.includes(part)) continue;
      facts.push(part);
      known = addLooks(known, looksSaid(part));
      for (const one of fabricsIn(part)) fabric.add(one);
    }
    return facts.length ? { ...item, facts } : item;
  });
}

// What the bot can search and answer by in a line, for who writes it. The rest of its words the AI still reads.
export function readFact(fact: string): { looks: Looks; fabrics: string[]; colours: string[] } {
  return { looks: looksSaid(fact), fabrics: [...new Set(wordsSaid(fact).flatMap((word) => fabricOf(word) ?? []))], colours: clausesOf(fact).flatMap(coloursSaid) };
}
