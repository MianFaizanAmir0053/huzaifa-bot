"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/auth/admin";
import { coveredBy, MAX_FACTS, MAX_PICKED, ProductFactSchema, type ProductFact } from "@/catalog/facts";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings, saveShopSettings } from "@/shop/settings-store";
import { loadPlainItems } from "@/storefront/catalog";
import type { Answer, Found, Preview, Trial } from "./types";
import { findPieces, previewOf, tidied, trialOf, withDraft } from "./view";

// While it is being written a line may still say nothing.
const DraftSchema = ProductFactSchema.extend({ id: ProductFactSchema.shape.id.nullable(), fact: z.string().trim().max(300) });
const PreviewInput = DraftSchema.extend({ all: z.boolean() });
const SearchInput = z.object({ q: z.string().trim().max(100), covers: ProductFactSchema.shape.covers });
const QuestionInput = z.object({ question: z.string().trim().min(1).max(500), draft: DraftSchema.nullable() });

const TOO_MUCH: Record<string, string> = {
  covers: "“Which products” is too long. Use at most 200 letters, or make a second line.",
  fact: "Write what is true of these products, in 3 to 300 letters.",
  also: `One line can have at most ${MAX_PICKED} pieces picked by hand. Make a second line for the rest.`,
  except: `One line can leave out at most ${MAX_PICKED} pieces. Use words that fit fewer products.`,
};
const whatIsWrong = (error: z.ZodError): string => TOO_MUCH[String(error.issues[0]?.path[0])] ?? "Something in the form can't be read. Refresh the page and try again.";

async function answering<T>(what: string, work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { data: await work() };
  } catch (error) {
    console.error(`${what} failed`, error);
    return { error: "Couldn't load the products right now. Try again in a moment." };
  }
}

// What a line would cover, before it is saved.
export async function previewFact(input: unknown): Promise<Answer<Preview>> {
  await requireAdmin();
  const parsed = PreviewInput.safeParse(input);
  if (!parsed.success) return { error: whatIsWrong(parsed.error) };
  const { all, ...draft } = parsed.data;
  return answering("Previewing a product fact", async () => {
    const [items, { productFacts }] = await Promise.all([loadPlainItems(), loadShopSettings(createSupabaseServiceClient())]);
    return previewOf(items, productFacts, draft, all);
  });
}

// Pieces to pick by hand.
export async function searchPieces(input: unknown): Promise<Answer<Found>> {
  await requireAdmin();
  const parsed = SearchInput.safeParse(input);
  if (!parsed.success) return { error: "Write a shorter name or code." };
  return answering("Searching a piece for a product fact", async () => findPieces(await loadPlainItems(), parsed.data.q, parsed.data.covers));
}

// A customer's question, answered without the AI. `draft`: the line that is being written counts too.
export async function askQuestion(input: unknown): Promise<Answer<Trial>> {
  await requireAdmin();
  const parsed = QuestionInput.safeParse(input);
  if (!parsed.success) return { error: "Write a question of at most 500 letters." };
  return answering("Testing a question", async () => {
    const [items, { productFacts }] = await Promise.all([loadPlainItems(), loadShopSettings(createSupabaseServiceClient(), { fresh: true })]);
    return trialOf(items, withDraft(productFacts, parsed.data.draft), parsed.data.question);
  });
}

// Changes the lines and nothing else of the shop's settings, which are read again first.
async function changeLines(change: (lines: ProductFact[]) => ProductFact[] | string): Promise<string | null> {
  const client = createSupabaseServiceClient();
  const current = await loadShopSettings(client, { fresh: true });
  const productFacts = change(current.productFacts);
  if (typeof productFacts === "string") return productFacts;
  await saveShopSettings(client, { ...current, productFacts });
  // The website shows the lines too.
  revalidatePath("/", "layout");
  return null;
}

export async function saveFact(input: unknown): Promise<ActionState> {
  await requireAdmin();
  const draft = DraftSchema.safeParse(input);
  if (!draft.success) return { error: whatIsWrong(draft.error) };
  const parsed = ProductFactSchema.safeParse({ ...draft.data, id: draft.data.id ?? "new" });
  if (!parsed.success) return { error: whatIsWrong(parsed.error) };
  try {
    const items = await loadPlainItems();
    const line = tidied(items, parsed.data);
    if (!coveredBy(items, line).pieces.length) return { error: "Not saved: no product is covered. Change the words or add a piece by hand." };
    const refused = await changeLines((lines) => {
      if (lines.some(({ id }) => id === line.id)) return lines.map((one) => (one.id === line.id ? line : one));
      // Removed in another window meanwhile, or new.
      return lines.length < MAX_FACTS ? [...lines, { ...line, id: randomUUID() }] : `Not saved: there is room for ${MAX_FACTS} lines. Remove one first.`;
    });
    return refused ? { error: refused } : { message: "Saved. The bot uses it within a minute." };
  } catch (error) {
    console.error("Saving a product fact failed", error);
    return { error: "Could not save. Try again." };
  }
}

export async function removeFact(id: unknown): Promise<ActionState> {
  await requireAdmin();
  const parsed = ProductFactSchema.shape.id.safeParse(id);
  if (!parsed.success) return { error: "Could not remove it. Refresh the page and try again." };
  try {
    await changeLines((lines) => lines.filter((line) => line.id !== parsed.data));
    return { message: "Removed. The bot stops using it within a minute." };
  } catch (error) {
    console.error("Removing a product fact failed", error);
    return { error: "Could not remove it. Try again." };
  }
}
