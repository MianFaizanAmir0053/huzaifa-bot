import { tryQuestion } from "../../../agent/try-question";
import { coveredBy, ProductFactSchema, readFact, withFacts, type ProductFact } from "../../../catalog/facts";
import { clausesOf, LOOKS } from "../../../catalog/looks";
import type { CatalogItem } from "../../../catalog/search";
import { pickProducts } from "../../../photos/pick";
import { has, type Draft, type Found, type Piece, type Preview, type SavedLine, type Trial } from "./types";

// The shop's lines and its catalog, as the page for product facts shows them. Only what it shows leaves the server.

const FIRST = 12;
const MAX_FOUND = 8;

const pieceOf = ({ sku, name, category }: CatalogItem): Piece => ({ sku, name, kind: category });
const byName = (a: CatalogItem, b: CatalogItem) => a.name.localeCompare(b.name, "en", { numeric: true }) || a.sku.localeCompare(b.sku, "en", { numeric: true });

// The saved lines with this one in its place, or after them when it is new. One that isn't complete yet changes nothing.
export function withDraft(saved: readonly ProductFact[], draft: Draft | null): readonly ProductFact[] {
  const line = draft && ProductFactSchema.safeParse({ ...draft, id: draft.id ?? "new" }).data;
  if (!line) return saved;
  return saved.some(({ id }) => id === line.id) ? saved.map((one) => (one.id === line.id ? line : one)) : [...saved, line];
}

// What the bot can search by in a fact, in the words the page uses for it.
export function searchableIn(fact: string): string[] {
  const { looks, fabrics, colours } = readFact(fact);
  const names = [...fabrics, ...[...looks.has].map((look) => LOOKS[look].short), ...[...looks.hasNot].map((look) => `no ${LOOKS[look].short}`), ...colours.map((colour) => (colour === "skyblue" ? "sky blue" : colour))];
  return [...new Set(names)];
}

// The part of a fact that came through to a piece: undefined when all of it did, "" when nothing.
function partTaken(fact: string, facts: readonly string[]): string | undefined {
  if (facts.includes(fact)) return undefined;
  const clauses = clausesOf(fact);
  return facts.find((one) => clausesOf(one).every((clause) => clauses.includes(clause))) ?? "";
}

export function previewOf(items: readonly CatalogItem[], saved: readonly ProductFact[], draft: Draft, all = false): Preview {
  const { covers, also, except } = draft;
  const { pieces, none } = coveredBy(items, { covers, also });
  const byWords = new Set(coveredBy(items, { covers }).pieces);
  const fact = draft.fact.trim();
  const lines = withDraft(saved, draft);
  const told = new Map(lines === saved ? [] : withFacts(items, lines).map((item) => [item.id, item.facts ?? []]));
  const named = [...pieces].sort(byName).map((item) => {
    const facts = has(except, item.sku) ? undefined : told.get(item.id);
    const takes = facts && partTaken(fact, facts);
    return { ...pieceOf(item), byHand: !byWords.has(item), ...(takes === undefined ? {} : { takes }) };
  });
  const otherwise = named.filter((piece) => "takes" in piece);
  const first = new Set<Piece>([...named.slice(0, FIRST), ...otherwise.slice(0, FIRST)]);
  return {
    total: named.length,
    pieces: all ? named : named.filter((piece) => first.has(piece) || piece.byHand || has(except, piece.sku)),
    otherwise: otherwise.length,
    missing: none,
    searchable: searchableIn(fact),
  };
}

export const savedLines = (items: readonly CatalogItem[], saved: readonly ProductFact[]): SavedLine[] =>
  saved.map((line) => {
    const { pieces, none } = coveredBy(items, line);
    return { line, count: pieces.length, missing: none.map(({ group }) => group) };
  });

// A line as it is kept: a piece that was picked by hand and then left out needs neither note.
export function tidied(items: readonly CatalogItem[], line: ProductFact): ProductFact {
  const byWords = coveredBy(items, { covers: line.covers }).pieces.map(({ sku }) => sku);
  const once = (codes: readonly string[]) => codes.filter((sku, at) => !has(codes.slice(0, at), sku));
  return {
    ...line,
    also: once(line.also).filter((sku) => !has(line.except, sku)),
    except: once(line.except).filter((sku) => has(byWords, sku) || !has(line.also, sku)),
  };
}

export function findPieces(items: readonly CatalogItem[], q: string, covers: string): Found {
  if (!q.trim()) return { pieces: [], total: 0, closest: false };
  const { items: found, total, closest } = pickProducts(items, new Map(), q, MAX_FOUND);
  const byWords = new Set(coveredBy(items, { covers }).pieces);
  return { pieces: found.map((item) => ({ ...pieceOf(item), named: byWords.has(item) })), total, closest };
}

export function trialOf(items: readonly CatalogItem[], lines: readonly ProductFact[], question: string): Trial {
  const { read, pieces, closest, line, unmatched } = tryQuestion(question, withFacts(items, lines));
  return {
    question,
    read,
    closest,
    line,
    unmatched,
    pieces: pieces.map(({ sku, name, category, facts, has, hasNot, unknown }) => ({ sku, name, category, facts, has, hasNot, unknown })),
  };
}
