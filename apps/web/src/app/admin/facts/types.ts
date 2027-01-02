import type { Tried } from "../../../agent/try-question";
import type { ProductFact } from "../../../catalog/facts";

// What the page for product facts shows and sends. The browser loads this file, so nothing of catalog/ may come with it but
// types: the whole search would come along.

// A line while it is being written. `id`: the saved line it changes, null for a new one.
export type Draft = Omit<ProductFact, "id"> & { id: string | null };
export const EMPTY: Draft = { id: null, covers: "", fact: "", also: [], except: [] };

export type Piece = { sku: string; name: string; kind: string };

// A piece that a line names, whether or not it is left out.
export type NamedPiece = Piece & {
  byHand: boolean;
  // Its own name, or a line about fewer pieces, says otherwise: the part of this line that it takes, "" for none of it.
  takes?: string;
};

export type Missing = { group: string; word?: string };

export type Preview = {
  // All the pieces the line names, those left out as well.
  total: number;
  // The first of them, the first that take only a part of it, and every one that was picked by hand or left out. All of
  // them when asked.
  pieces: NamedPiece[];
  // How many take only a part of it.
  otherwise: number;
  missing: Missing[];
  // What the bot can search by in the fact: "fleece", "no collar".
  searchable: string[];
};

export type SavedLine = { line: ProductFact; count: number; missing: string[] };

// `named`: the words of the line name it already.
export type FoundPiece = Piece & { named: boolean };
export type Found = { pieces: FoundPiece[]; total: number; closest: boolean };

export type Trial = Omit<Tried, "pieces"> & { question: string; pieces: Omit<Tried["pieces"][number], "id">[] };

export type Answer<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

const code = (sku: string) => sku.trim().toLowerCase();
export const has = (codes: readonly string[], sku: string): boolean => codes.some((one) => code(one) === code(sku));
const without = (codes: readonly string[], sku: string) => codes.filter((one) => code(one) !== code(sku));

// `named`: the line names it by its words, so it needn't be picked by hand.
export const takeIn = (draft: Draft, sku: string, named: boolean): Draft => ({
  ...draft,
  also: named || has(draft.also, sku) ? draft.also : [...draft.also, sku],
  except: without(draft.except, sku),
});
export const leaveOut = (draft: Draft, sku: string): Draft => (has(draft.except, sku) ? draft : { ...draft, except: [...draft.except, sku] });

export const namesPieces = ({ covers, also }: Pick<Draft, "covers" | "also">): boolean => covers.trim() !== "" || also.length > 0;
// As short as the shortest one that can be saved.
export const saysSomething = ({ fact }: Pick<Draft, "fact">): boolean => fact.trim().length >= 3;

export const sameLine = (a: Draft, b: Draft): boolean =>
  a.covers === b.covers && a.fact === b.fact && [[a.also, b.also], [a.except, b.except]].every(([one, other]) => one!.length === other!.length && one!.every((sku) => has(other!, sku)));

export const products = (count: number): string => `${count.toLocaleString("en-PK")} ${count === 1 ? "product" : "products"}`;

export const missingText = ({ group, word }: Missing): string =>
  word
    ? `No product has the word “${word}” in its name. Add pieces by hand below, or use the kind, such as sweatshirts.`
    : `No product has all the words of “${group}” in its name. Use fewer words, or add pieces by hand below.`;
