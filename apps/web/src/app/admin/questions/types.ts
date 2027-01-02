import type { Place } from "../../../unanswered/list";

// What /admin/questions shows and sends. The browser loads this file, so nothing of unanswered/ or catalog/ may come with
// it but types: the whole search would come along.

export type Asked = {
  // "2 hours ago", and the whole date for its tooltip.
  when: string;
  date: string;
  // The chat it was asked in.
  href: string;
  words: string | null;
  // What the team answered in the chat after that.
  answer: string | null;
};

export type QuestionView = {
  key: string;
  // "Which neck do these have?", "Is delivery free?"
  title: string;
  // "Sweatshirts", "Shop info"; null when it isn't known what it is about.
  about: string | null;
  // What they asked for: "collar", "black".
  wants: string[];
  customers: number;
  asked: number;
  // "2 hours ago"
  last: string;
  place: Place;
  // Nobody wrote it down for these yet, the most asked first.
  pieces: { sku: string; name: string; href: string }[];
  // The words that name the whole kind in a product fact ("sweatshirts"), and how many products that is.
  kind: { covers: string; count: number } | null;
  // What the team told a customer, ready to be saved: "Round neck". Null when nobody answered.
  suggestion: string | null;
  // "Round neck, fleece": an example for the empty field.
  example: string;
  asks: Asked[];
};

// Where the answer goes: on some pieces or a whole kind, or into a text of Shop info.
export type AnswerTo = { to: "pieces"; skus: string[] } | { to: "kind"; covers: string } | { to: "shop" };

export type Result = { message: string; error?: undefined } | { error: string; message?: undefined };
