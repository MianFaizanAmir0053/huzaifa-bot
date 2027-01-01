import { expect, it } from "vitest";
import { findChats, viewOf } from "./views";

const chat = (name: string, phone: string | null, preview: string | null = null, reason: string | null = null) => ({ name, phone, preview, reason });
const chats = [chat("Test Ayesha", "923000000001", "hoodie hai?"), chat("Test Bilal", "923000000002", null, "Wants to order: Polo Shirt"), chat("Unknown customer", null, "Order 4455 kab aye ga")];
const names = (words: string) => findChats(chats, words).map(({ name }) => name);

it("knows its tabs, and nothing else from the address", () => {
  expect([viewOf("reply"), viewOf("all"), viewOf("human"), viewOf(null)]).toEqual(["reply", "all", null, null]);
});

it("finds a chat by name, message or what they want", () => {
  expect(names("ayesha")).toEqual(["Test Ayesha"]);
  expect(names("HOODIE  test")).toEqual(["Test Ayesha"]);
  expect(names("polo")).toEqual(["Test Bilal"]);
  expect(names("ayesha polo")).toEqual([]);
});

it("finds a number however it is typed", () => {
  for (const typed of ["03000000002", "0300 000-0002", "+92 300 0000002", "0000002"]) expect(names(typed)).toEqual(["Test Bilal"]);
  expect(names("4455")).toEqual(["Unknown customer"]);
});
