"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "../../../auth/admin";
import { coveredBy, MAX_PICKED, ProductFactSchema } from "../../../catalog/facts";
import { createSupabaseServiceClient } from "../../../lib/supabase/service";
import type { ShopSettings } from "../../../shop/settings";
import { loadShopSettings, saveShopSettings } from "../../../shop/settings-store";
import { loadPlainItems } from "../../../storefront/catalog";
import type { AnswerTo, Result } from "./types";
import { answers, topicOfKey, withAnswer, withText } from "./view";

const Key = z.string().trim().min(1).max(200);
const Question = z.object({ key: Key, place: z.enum(["facts", "photo", "delivery", "payment", "returns", "address", "otherFaq"]) });
const To = z.discriminatedUnion("to", [
  z.object({ to: z.literal("pieces"), skus: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_PICKED) }),
  z.object({ to: z.literal("kind"), covers: z.string().trim().min(1).max(200) }),
  z.object({ to: z.literal("shop") }),
]);
const UNREADABLE = "Something in the form can't be read. Refresh the page and try again.";
const MAX_TEXT = 1_000;

// Changes only what `change` changes: the settings are read again first.
async function changeShop(change: (shop: ShopSettings) => ShopSettings | string): Promise<ShopSettings | string> {
  const client = createSupabaseServiceClient();
  const changed = change(await loadShopSettings(client, { fresh: true }));
  if (typeof changed === "string") return changed;
  await saveShopSettings(client, changed);
  // The website shows the facts and the texts too.
  revalidatePath("/", "layout");
  return changed;
}

const awayWith = (shop: ShopSettings, key: string): ShopSettings => ({ ...shop, questionsPutAway: [...shop.questionsPutAway.filter((one) => one.key !== key), { key, at: new Date().toISOString() }] });

export async function saveAnswer(question: { key: string; place: string; words: string | null }, to: AnswerTo, answer: string): Promise<Result> {
  await requireAdmin();
  const asked = Question.safeParse(question);
  const place = To.safeParse(to);
  const topic = asked.success ? topicOfKey(asked.data.key) : undefined;
  if (!asked.success || !place.success || !topic || asked.data.place === "photo") return { error: UNREADABLE };
  const { key } = asked.data;
  const said = typeof answer === "string" ? answer.trim() : "";
  const target = place.data;
  // One that nothing else shows to be answered is put away.
  const settled = (shop: ShopSettings) => (topic === "other" ? awayWith(shop, key) : shop);
  try {
    if (target.to === "shop") {
      if (asked.data.place === "facts") return { error: UNREADABLE };
      if (said.length < 3 || said.length > MAX_TEXT) return { error: `Write an answer of 3 to ${MAX_TEXT} letters.` };
      const field = asked.data.place;
      const saved = await changeShop((shop) => {
        const changed = withText(shop, field, topic, said);
        return typeof changed === "string" ? changed : settled(changed);
      });
      return typeof saved === "string" ? { error: saved } : { message: "Saved in Shop info. The bot uses it within a minute." };
    }

    const line = ProductFactSchema.safeParse({ id: randomUUID(), covers: target.to === "kind" ? target.covers : "", fact: said, also: target.to === "pieces" ? target.skus : [], except: [] });
    if (!line.success) return { error: "Write what is true of these products, in 3 to 300 letters." };
    const items = await loadPlainItems();
    const { pieces } = coveredBy(items, line.data);
    if (!pieces.length) return { error: "Not saved: these products aren't in the catalog any more. Refresh the page." };
    const saved = await changeShop((shop) => {
      const productFacts = withAnswer(shop.productFacts, line.data);
      return typeof productFacts === "string" ? productFacts : settled({ ...shop, productFacts });
    });
    if (typeof saved === "string") return { error: saved };
    return {
      message: answers(topic, items, saved, pieces)
        ? "Saved. The bot uses it within a minute."
        : "Saved, but for some of these products it doesn't answer the question yet, so the question stays. You can change the words under Product facts.",
    };
  } catch (error) {
    console.error("Saving an answer failed", error);
    return { error: "Could not save. Try again." };
  }
}

// Not needed: it is listed again when a customer asks after this.
export async function putAway(key: string): Promise<Result> {
  await requireAdmin();
  const parsed = Key.safeParse(key);
  if (!parsed.success) return { error: UNREADABLE };
  try {
    await changeShop((shop) => awayWith(shop, parsed.data));
    return { message: "Put away. It comes back if a customer asks again." };
  } catch (error) {
    console.error("Putting a question away failed", error);
    return { error: "Could not put it away. Try again." };
  }
}

export async function bringBack(key: string): Promise<Result> {
  await requireAdmin();
  const parsed = Key.safeParse(key);
  if (!parsed.success) return { error: UNREADABLE };
  try {
    await changeShop((shop) => ({ ...shop, questionsPutAway: shop.questionsPutAway.filter((one) => one.key !== parsed.data) }));
    return { message: "It is back in the list." };
  } catch (error) {
    console.error("Bringing a question back failed", error);
    return { error: "Could not bring it back. Try again." };
  }
}
