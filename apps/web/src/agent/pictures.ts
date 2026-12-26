import type { Language } from "@huzaifa/contracts";
import { productsByCode } from "../catalog/codes";
import { extractFilters, searchCatalog, type CatalogItem } from "../catalog/search";
import { CATEGORY_FAMILIES, COLOR_FAMILIES, fold, sameFamily, tokenize } from "../catalog/vocabulary";
import { readWords, type Term } from "../catalog/words";
import { SENTENCE_SPLIT } from "./compose";
import { asksSize } from "./fit";
import { ALL_OF_THEM, inPlace } from "./places";

// A customer's picture, mostly a screenshot from one of the shop's videos. Few pieces have a shop photo to recognise
// them by, so unless one of those or the words in the picture tell which piece it is, only the team can.

// What the model sees in it: the piece in a few words ("" for no clothes), and what is written there. In a video, each
// of its different `pieces`.
export type SeenPicture = { shows: string; text: string; pieces: string[] };

// Do the words in the picture name the piece: its code, or its name but for the colour ("Levi's 511 original" is the
// "Levi's 511 Mid Blue Jeans")? A name with one telling word needs its garment too ("BDG hoodies").
export function namedInPicture(text: string, piece: CatalogItem, catalog: readonly CatalogItem[]): boolean {
  if (!text.trim()) return false;
  if (productsByCode(text, catalog).some(({ id }) => id === piece.id)) return true;
  const key = ({ kind, value }: Term) => `${kind}:${value}`;
  const written = new Set(readWords(catalog, text).terms.map(key));
  const colour = new Set(tokenize(piece.color ?? ""));
  const name = readWords(catalog, tokenize(piece.name.replace(/\([^)]*\)/g, " ")).filter((word) => !colour.has(word)).join(" ")).terms;
  const telling = name.filter(({ kind }) => kind === "brand" || kind === "word");
  const garment = name.some((term) => term.kind === "category" && written.has(key(term)));
  return telling.length > 0 && telling.every((term) => written.has(key(term))) && (telling.length > 1 || garment);
}

const NOT = "(?:nah?i+n?|nhi|nai)";
const HAS_NOT = new RegExp(
  [
    String.raw`\b(?:do|does|did)(?:n['’]?t|\s+not)\s+(?:\w+\s+){0,2}?(?:have|carry|stock|sell|see|find)\b`,
    String.raw`\b(?:can(?:['’]?t|not)|could(?:n['’]?t|\s+not))\s+(?:\w+\s+)?find\b|\bhave\s+no\b|\bno\s+(?:exact\s+)?match\b`,
    String.raw`\b(?:is|are|it['’]?s)?(?:n['’]?t|\s+not)\s+(?:\w+\s+){0,2}?(?:available|in\s+stock|in\s+our)\b|\bunavailable\b|\b(?:out\s+of\s+stock|sold\s+out)\b`,
    String.raw`\b${NOT}\s+(?:hai|hain|he|hy|h|mil\w*|available|mojood|maujood)\b|\b(?:available|mojood|maujood|stock\s+mein)\s+${NOT}\b|\bkhatam\b`,
    String.raw`نہیں\s*(?:ہے|ہیں|مل)|(?:دستیاب|موجود)\s*نہیں|ختم`,
  ].join("|"),
  "iu",
);
const IS_THE_ONE = new RegExp(
  [
    String.raw`^\s*(?:yes\b|(?:ji\s+)?(?:haan|bilkul)\b|جی\s*(?:ہاں|بالکل))`,
    String.raw`\b(?:this|that|it|here)(?:['’]?s|\s+is|\s+are)\s+(?:the|your|our|exactly|it)\b|\bhere\s+it\s+is\b|\blooks?\s+like\s+(?:our|the\s+(?:one|piece|item|same))\b`,
    String.raw`\b(?:the\s+same|exact(?:ly)?)\b|\bfound\s+(?:it|the|this|your)\b|\bwe\s+(?:do\s+)?have\b(?!\s+(?:it\s+)?in\s+sizes?\b)`,
    String.raw`\bye(?:h)?\s+(?:wahi|wohi|hi|rah[aiey]+|hamar[aiey]+)\b|\b(?:wahi|wohi|yehi|yahi|same)\s+(?:hai|hain|he|h|piece|item|wal[aiey]+)\b|\b(?:available|mojood|maujood)\s+(?:hai|hain|he|h)\b|\bhamare\s+pa+s\b`,
    String.raw`یہ\s*(?:وہی|رہی|رہا|رہے|ہمار)|(?:وہی|یہی)\s*(?:ہے|ہیں|وال|چیز)|(?:دستیاب|موجود)\s*(?:ہے|ہیں)|ہمارے\s*پاس`,
  ].join("|"),
  "iu",
);
const CLOSEST = /\b(?:closest|nearest|similar|milt[aiey]+|qareeb\w*)\b|ملتی|ملتے|ملتا|قریب/iu;

export const saysHasNot = (messages: readonly string[]): boolean => messages.some((message) => HAS_NOT.test(message));
// A sentence that settles what nobody has checked: that a piece is the one, or that the shop doesn't have it.
const settles = (sentence: string) => HAS_NOT.test(sentence) || (IS_THE_ONE.test(sentence) && !CLOSEST.test(sentence) && !/[?؟]\s*$/u.test(sentence));

export const CLOSEST_LINE: Record<Language, string> = {
  en: "These are the closest I have 👇",
  roman_ur: "Is se milte julte ye hain 👇",
  ur: "اس سے ملتے جلتے یہ ہیں 👇",
};

// The model's reply to a picture nobody has recognised: what it can't know goes out of it, the cards are only the closest,
// and the customer always hears that the team looks at the picture.
export function unsureReply(messages: readonly string[], options: { cards: boolean; language: Language; teamLine: string }): string[] {
  const parts = messages.map((message) => message.split(SENTENCE_SPLIT).filter((sentence) => sentence.trim()));
  const pointed = parts.flat().some((sentence) => sentence.includes("👇") && !settles(sentence));
  let lead = options.cards && !pointed ? CLOSEST_LINE[options.language] : undefined;
  const takeLead = () => {
    const line = lead;
    lead = undefined;
    return line ? [line] : [];
  };
  const kept = parts.map((sentences) => sentences.flatMap((sentence) => (settles(sentence) ? takeLead() : [sentence.trim()])).join(" ")).filter(Boolean);
  if (lead) {
    if (kept.length && !/[?؟]\s*$/u.test(kept[0]!)) kept[0] += ` ${lead}`;
    else kept.unshift(lead);
  }
  if (kept.some((message) => /\bteam\b|ٹیم/iu.test(message))) return kept;
  return [...kept.slice(0, -1), [...kept.slice(-1), options.teamLine].join(" ")];
}

// A price or an address written in the video isn't the shop's word; signs would format the message, commas split a name.
const NOT_THE_PIECE = /(?:\b(?:rs|pkr)\b\.?|₨)\s*[\d.,]+|\b[\d,]+\s*\/-|\b(?:https?:\/\/|www\.)\S+|@\S+|[*_~`{}[\],،]/giu;

// The pieces the model lists in a video, each once: "grey puffer jacket" and "grey Nautica puffer jacket" are one, seen
// twice.
export function differentPieces(listed: readonly string[]): string[] {
  const within = (part: string, whole: string) => tokenize(part).every((word) => tokenize(whole).includes(word));
  const pieces: string[] = [];
  for (const piece of listed.map((said) => said.replace(NOT_THE_PIECE, " ").replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean)) {
    const twin = pieces.findIndex((other) => within(piece, other) || within(other, piece));
    if (twin < 0) pieces.push(piece);
    else if (piece.length > pieces[twin]!.length) pieces[twin] = piece;
  }
  return pieces;
}

// A video, often one of the shop's own, shows several pieces one after another. Which one they want comes before its size.
const IN_VIDEO: Record<Language, { before: string; more: string; after: string }> = {
  en: { before: "I can see these in your video: ", more: " and more", after: ". Which one do you want?" },
  roman_ur: { before: "Aap ki video mein ye nazar aa rahe hain: ", more: " aur bhi", after: ". Aap ko kaunsa piece chahiye?" },
  ur: { before: "آپ کی ویڈیو میں یہ نظر آ رہے ہیں: ", more: " اور بھی", after: "۔ آپ کو کون سا پیس چاہیے؟" },
};

export function whichInVideo(pieces: readonly string[], language: Language): string {
  const { before, more, after } = IN_VIDEO[language];
  return `${before}${pieces.slice(0, 4).join(", ")}${pieces.length > 4 ? more : ""}${after}`;
}

// The pieces that question named, in its order.
export function askedInVideo(sent: readonly string[]): string[] {
  for (const said of sent) {
    for (const { before, more, after } of Object.values(IN_VIDEO)) {
      const [, asked] = said.split(before);
      const names = asked?.includes(after) ? asked.split(after)[0]! : undefined;
      if (names !== undefined) return (names.endsWith(more) ? names.slice(0, -more.length) : names).split(", ");
    }
  }
  return [];
}

// Which of them the answer means: by their place ("doosri wali", "2"), all of them ("dono"), or what it says of them
// ("hoodie wali", "the green one").
export function pickedInVideo(words: string, pieces: readonly string[]): string[] {
  if (pieces.length && ALL_OF_THEM.test(words)) return [...pieces];
  const placed = inPlace(words, pieces, true);
  const { category, color, text = "" } = extractFilters(words);
  if (placed.length || (!category && !color && !text)) return placed;
  const alike = (families: readonly (readonly string[])[]) =>
    pieces.filter((piece) => {
      const its = extractFilters(piece);
      const fits = (said: string | undefined, seen: string | undefined, family: readonly (readonly string[])[]) => !said || said === seen || (seen !== undefined && families.length > 0 && sameFamily(family, said, seen));
      const called = tokenize(piece).map(fold);
      return fits(category, its.category, CATEGORY_FAMILIES) && fits(color, its.color, COLOR_FAMILIES) && tokenize(text).every((word) => called.includes(fold(word)));
    });
  // "Jacket wali" is the jacket, not the hoodie next to it.
  const exact = alike([]);
  return exact.length ? exact : alike(CATEGORY_FAMILIES);
}

// The cards that went out with that question, by the piece each was for. One that fits two of them alike could be either.
export function cardsInVideo(pieces: readonly string[], cards: readonly CatalogItem[]): Map<string, CatalogItem> {
  return new Map(
    cards.flatMap((card) => {
      const fitting = (colour: boolean) =>
        pieces
          .flatMap((piece) => searchCatalog([card], { ...extractFilters(piece), size: undefined, ...(colour ? {} : { color: undefined }) }, 1).matches.map(({ tellingWords }) => ({ piece, tellingWords })))
          .sort((a, b) => b.tellingWords - a.tellingWords);
      const byColour = fitting(true);
      const [best, next] = byColour.length ? byColour : fitting(false);
      return best && best.tellingWords !== next?.tellingWords ? [[best.piece, card] as const] : [];
    }),
  );
}

// "This is our BDG Hoodie 👇 What size do you need?" is two sentences too.
const AT_SIGN_TOO = new RegExp(`${SENTENCE_SPLIT.source}|(?<=\\p{Extended_Pictographic}\\uFE0F?)\\s+`, "u");

export function withoutSizeQuestion(messages: readonly string[]): string[] {
  return messages.map((message) => message.split(AT_SIGN_TOO).filter((sentence) => !asksSize([sentence])).join(" ").trim()).filter(Boolean);
}

// The team was called in for a picture (below, and unopened.ts).
export const ABOUT_PICTURE = /^\s*sent a (?:picture|photo|video)\b/i;

const BUYS_IT = "They'd like to buy it";
export const buysPicture = (reason: string): boolean => reason.endsWith(BUYS_IT);

// Why the team is called in: with what the model saw, which is all the team has until it opens the picture.
export function pictureReason({ shows, text }: Omit<SeenPicture, "pieces">, wantsToBuy: boolean, fromVideo = false): string {
  const written = text.replace(/\s+/g, " ").trim().slice(0, 80);
  return `Sent a ${fromVideo ? "video" : "picture"}, which piece is it? ${shows.replace(/\s+/g, " ").trim().slice(0, 120)}${written ? ` (written in it: "${written}")` : ""}${wantsToBuy ? `. ${BUYS_IT}` : ""}`;
}
