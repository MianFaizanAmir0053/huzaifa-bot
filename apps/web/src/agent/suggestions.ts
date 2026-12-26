import type { Language } from "@huzaifa/contracts";
import { relatedProducts } from "../catalog/related";
import { isInStock, type CatalogItem } from "../catalog/search";
import { productLabel, type StyleIndex } from "../catalog/styles";
import { traitsOf } from "../catalog/traits";
import { titleCase } from "../storefront/types";
import { formatPrice } from "./compose";
import { categoryUrl, kidsUrl, productUrl } from "./links";

// One text message after a reply's new product cards: a few related pieces with their price (and page link once the
// website's address is known), then the card's category on the website. Built by code from the database, never by the
// model, so names, prices and links are always right.

const HEADING: Record<Language, string> = {
  en: "You may also like:",
  roman_ur: "Ye bhi pasand aa sakte hain:",
  ur: "یہ بھی پسند آ سکتے ہیں:",
};

// Where there is more like the cards: a category, the kids' pieces, or the kids' pieces of a category.
export type More = { category?: string; kids?: boolean };

const moreUrl = (siteUrl: string, { category, kids }: More) => (kids ? kidsUrl(siteUrl, category) : categoryUrl(siteUrl, category ?? ""));

function browseLine(more: More, url: string, language: Language): string {
  const kind = more.category ? `${titleCase(more.category)} ` : "";
  if (language === "roman_ur") return `${more.kids ? "Kids " : ""}${kind}collection dekhein: ${url}`;
  if (language === "ur") return `${more.kids ? "بچوں کی " : ""}${kind}کلیکشن دیکھیں: ${url}`;
  return `Browse the ${more.kids ? "kids' " : ""}${kind}collection: ${url}`;
}

const BROWSE_LINE = /^(?:Browse the .+ collection|.+ collection dekhein|.+ کلیکشن دیکھیں): https?:\/\/\S+$/u;

export function suggestionMessage(input: { language: Language; items: readonly CatalogItem[]; more?: More; siteUrl?: string }): string | null {
  const { language, siteUrl, more } = input;
  const lines = input.items.map((item) => `• ${productLabel(item)} – ${formatPrice(item.pricePkr)}${siteUrl ? ` – ${productUrl(siteUrl, item.sku)}` : ""}`);
  const browse = siteUrl && more ? browseLine(more, moreUrl(siteUrl, more), language) : null;
  const parts = [...(lines.length ? [HEADING[language], ...lines] : []), ...(browse ? [browse] : [])];
  return parts.length ? parts.join("\n") : null;
}

export type SuggestionInput = {
  language: Language;
  // This reply's new cards, in order: the suggestions follow the first.
  cards: readonly CatalogItem[];
  catalog: readonly CatalogItem[];
  // Never suggested: cards from the last replies and products the bot named lately (the cards here are left out too).
  exclude: ReadonlySet<string>;
  styles: StyleIndex;
  siteUrl?: string;
  // Links the reply already has (a {{catalog:…}} tag the model wrote): not repeated.
  linked?: ReadonlySet<string>;
};

export type Suggestion = {
  text: string;
  // The products the message names, so a later "the second one" or a handoff can find them.
  productIds: string[];
};

export function suggestionFor(input: SuggestionInput): Suggestion | null {
  const [first] = input.cards;
  if (!first) return null;
  const { language, siteUrl } = input;
  // The way to more of the card's kind, unless none of it is in stock (the card of a sold-out piece they asked for).
  // Kids' pieces lead to the kids' ones: of that kind when there are more, else of every kind.
  const kindOf = (item: CatalogItem) => item.category.trim().toLowerCase();
  const kids = input.cards.every((card) => traitsOf(card).age === "kids");
  const shown = new Set(input.cards.map((card) => card.id));
  const stocked = input.catalog.filter((item) => isInStock(item) && (!kids || traitsOf(item).age === "kids"));
  const ofKind = stocked.filter((item) => kindOf(item) === kindOf(first));
  const oneKind = input.cards.every((card) => kindOf(card) === kindOf(first)) && (!kids || ofKind.some((item) => !shown.has(item.id)));
  const more: More | undefined = kids ? (stocked.length ? { kids, category: oneKind ? first.category.trim() : undefined } : undefined) : ofKind.length ? { category: first.category.trim() } : undefined;
  const linked = Boolean(siteUrl && more && input.linked?.has(moreUrl(siteUrl, more)));
  // The cards' own designs are left out: each card already names its other colours ("Aur colours: Ivory, White").
  const designs = new Set(input.cards.map((card) => input.styles.styleOf(card)));
  const exclude = new Set([...input.exclude, ...input.catalog.filter((item) => designs.has(input.styles.styleOf(item))).map((item) => item.id)]);
  // Three cards are plenty to look at: only the way to see more.
  const items = input.cards.length >= 3 ? [] : relatedProducts(first, input.catalog, exclude, 3, input.styles);
  const text = suggestionMessage({ language, items, more: linked ? undefined : more, siteUrl });
  return text ? { text, productIds: items.map((item) => item.id) } : null;
}

// A message built by suggestionMessage (the evals leave these out when judging the reply itself).
export function isSuggestionMessage(text: string): boolean {
  const first = text.trim().split("\n")[0]?.trim() ?? "";
  return Object.values(HEADING).includes(first) || BROWSE_LINE.test(first);
}
