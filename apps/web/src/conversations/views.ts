import type { ChatGroup } from "./status";

// The tabs over the list of chats, as they stand in the address.
export const VIEWS = ["reply", "off", "on", "all"] as const satisfies (ChatGroup | "all")[];
export type View = (typeof VIEWS)[number];

export const viewOf = (value: string | null): View | null => VIEWS.find((view) => view === value) ?? null;

// Every word has to be in the name, the number or the last message. A number may be typed as it is saved on a phone:
// "0300 1234567" finds 923001234567.
export function findChats<T extends { name: string; phone: string | null; preview: string | null; reason: string | null }>(chats: T[], words: string): T[] {
  const digits = words.replace(/[\s+()-]/g, "");
  if (/^\d{3,}$/.test(digits)) {
    const number = digits.replace(/^0+(?=\d{3})/, "");
    return chats.filter((chat) => chat.phone?.includes(number) || chat.preview?.includes(words.trim()));
  }
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  return chats.filter((chat) => {
    const text = [chat.name, chat.preview, chat.reason].join(" ").toLowerCase();
    return wanted.every((word) => text.includes(word));
  });
}
