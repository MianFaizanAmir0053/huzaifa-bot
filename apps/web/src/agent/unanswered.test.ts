import { describe, expect, it } from "vitest";
import type { ProductFact } from "../catalog/facts";
import { card, item, reply, turn } from "./test-chat";

// What a turn leaves for /admin/questions: made-up pieces and messages.
const casual = item("aaaaaaaa-1111-4111-8111-111111111111", "Casual Shirt", "casual shirt", ["L", "XL"]);
const norda = item("cccccccc-1111-4111-8111-111111111111", "Norda Sweatshirt", "sweatshirt", ["L", "XL"]);
const zara = item("dddddddd-1111-4111-8111-111111111111", "Zara Sweatshirt", "sweatshirt", ["L"]);
const photographed = { ...item("eeeeeeee-1111-4111-8111-111111111111", "Kappa Hoodie", "hoodie", ["L"]), imagePaths: ["products/e/a.jpg"] };
const catalog = [casual, norda, zara, photographed];
const written: ProductFact[] = [{ id: "1", covers: "sweatshirts", fact: "Fleece, round neck, black", also: [], except: [] }];

const ask = async (text: string, { answers, history = [], facts = [], shop = {} }: { answers?: Response[]; history?: Parameters<typeof turn>[1]; facts?: ProductFact[]; shop?: object } = {}) =>
  (await turn(text, history, answers, false, catalog, undefined, undefined, undefined, { shop: { productFacts: facts, ...shop } })).unanswered;

describe("what the bot couldn't answer", () => {
  it("is the neck of the very piece they ask about", async () => {
    expect(await ask("iska collar hai?", { history: [card(norda)] })).toEqual([{ topic: "neck", want: "collar", skus: [norda.sku] }]);
  });

  it("is nothing once the shop wrote it down", async () => {
    expect(await ask("iska collar hai?", { history: [card(norda)], facts: written })).toEqual([]);
  });

  it("is what nobody wrote of the pieces shown for a wish", async () => {
    const asked = await ask("fleece sweatshirt collar wali dikhao");
    expect(asked.map(({ topic, want }) => [topic, want])).toEqual(expect.arrayContaining([["fabric", "fleece"], ["neck", "collar"]]));
    expect(asked.find(({ topic }) => topic === "neck")?.skus).toEqual(expect.arrayContaining([norda.sku, zara.sku]));
    expect(asked.flatMap(({ skus }) => skus)).not.toContain(casual.sku);
  });

  it("isn't a wish that is known not to be met", async () => {
    expect(await ask("sweatshirt collar wali dikhao", { facts: written })).toEqual([]);
  });

  it("is the colour of pieces that have none recorded", async () => {
    expect((await ask("black sweatshirt dikhao")).find(({ topic }) => topic === "colour")).toMatchObject({ want: "black" });
  });

  it("is a photo that isn't here yet, and not one that is", async () => {
    expect(await ask("iski pic bhejo", { history: [card(norda)] })).toEqual([{ topic: "photos", skus: [norda.sku] }]);
    expect(await ask("iski pic bhejo", { history: [card(photographed)] })).toEqual([]);
  });

  it("is a question about the shop that Shop info leaves open, with the AI and without", async () => {
    const said = reply({ messages: ["Team aap ko exchange ke bare mein confirm karegi."], handoff: { requested: true, reason: "Asks whether an exchange is possible" } });
    expect(await ask("exchange ho sakta hai?")).toEqual([{ topic: "returns", skus: [] }]);
    expect(await ask("exchange ho sakta hai?", { answers: [said] })).toEqual([{ topic: "returns", skus: [] }]);
    expect(await ask("exchange ho sakta hai?", { shop: { returns: "Exchange within 7 days." } })).toEqual([]);
  });

  it("is the AI's own words when it is about something else", async () => {
    const said = reply({ messages: ["Team check kar ke batayegi."], handoff: { requested: true, reason: "Asks whether the shop sells gift cards" } });
    expect(await ask("gift card milta hai?", { answers: [said] })).toEqual([{ topic: "other", want: "Asks whether the shop sells gift cards", skus: [] }]);
  });

  it("isn't an order, nor a wish to talk to a person", async () => {
    const orders = reply({ messages: ["Ji zaroor! Team isi chat mein confirm karegi."], handoff: { requested: true, reason: "Wants to order: Norda Sweatshirt, size L" } });
    expect(await ask("norda sweatshirt L chahiye, order kar dein", { answers: [orders] })).toEqual([]);
    expect(await ask("mujhe kisi insaan se baat karni hai")).toEqual([]);
  });
});
