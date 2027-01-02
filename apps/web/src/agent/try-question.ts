import { extractFilters, hasProductIntent, searchCatalog, searchEach, separateAsks, coloursOf, oneOf, type CatalogItem, type SearchHit } from "../catalog/search";
import { onePerStyle, styleIndex } from "../catalog/styles";
import { gapLine, gapsAmongKinds, gapsOf, grants, wishesIn, wishLabel } from "../catalog/wishes";
import { detectLanguage } from "./fallback";

// A customer's question, answered by the search alone: what is read from it, which pieces it finds and what has to be said
// about them. For the test box in /admin/facts; no AI is asked, so it costs nothing and never uses up its limit.

export type TriedPiece = {
  id: string;
  sku: string;
  name: string;
  category: string;
  facts: string[];
  // Of what they asked for: what this piece has, what it surely doesn't have, and what nobody wrote down.
  has: string[];
  hasNot: string[];
  unknown: string[];
};

export type Tried = {
  // "Kind: shirt", "Colours: brown, green".
  read: { label: string; value: string }[];
  pieces: TriedPiece[];
  // None fits, these are the closest.
  closest: boolean;
  // What the bot says first, since no piece here is all they asked for; null when one is.
  line: string | null;
  // Words that no piece has: a name the shop doesn't sell, or just chat.
  unmatched: string[];
};

export function tryQuestion(question: string, catalog: readonly CatalogItem[]): Tried {
  const filters = extractFilters(question);
  const wishes = wishesIn(question);
  const label = (wish: (typeof wishes)[number]) => wishLabel(wish, "en");
  const read = [
    ["Kind", filters.category],
    [coloursOf(filters).length > 1 ? "Colours" : "Colour", oneOf(coloursOf(filters))],
    ["Size", filters.size],
    ["Up to", filters.maxPrice && `Rs ${filters.maxPrice.toLocaleString("en-US")}`],
    ["Must be", wishes.map(label).join(" + ")],
  ].flatMap(([name, value]) => (value ? [{ label: String(name), value: String(value) }] : []));
  if (!hasProductIntent(filters)) return { read, pieces: [], closest: false, line: null, unmatched: [] };
  const { styleOf } = styleIndex(catalog);
  const asks = separateAsks(question);
  const result = asks.length ? searchEach(catalog, asks, 4, { styleOf }) : searchCatalog(catalog, filters, 5, { styleOf });
  const hits = onePerStyle(result.matches.length ? result.matches : result.alternatives, (hit) => styleOf(hit.product)).slice(0, 3);
  const found = hits.map((hit) => hit.product);
  // Colour and size, as the search found them in the till's data.
  const shades = oneOf(coloursOf(filters));
  const rest = ({ color, sizeInStock }: SearchHit, state: boolean | undefined) => [
    ...(shades && state === (color === "unknown" ? undefined : color === "exact" || color === "near") ? [shades] : []),
    ...(filters.size && state === (sizeInStock ?? undefined) ? [`size ${filters.size}`] : []),
  ];
  const gaps = (asks.length ? gapsAmongKinds : gapsOf)(found, wishes);
  const spoken = new Set(wishes.flatMap((wish) => wish.options.flatMap((option) => (typeof option === "string" ? [option] : "typed" in option ? [option.typed, option.brand] : []))));
  return {
    read,
    pieces: hits.map((hit) => {
      const piece = hit.product;
      const by = (state: boolean | undefined) => [...wishes.filter((wish) => grants(piece, wish) === state).map(label), ...rest(hit, state)];
      return { id: piece.id, sku: piece.sku, name: piece.name, category: piece.category, facts: [...(piece.facts ?? [])], has: by(true), hasNot: by(false), unknown: by(undefined) };
    }),
    closest: !result.matches.length && found.length > 0,
    line: gaps.length ? gapLine(gaps, found, detectLanguage(question)) : null,
    unmatched: result.unmatchedWords.filter((word) => !spoken.has(word) && !wishesIn(word).length),
  };
}
