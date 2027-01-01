import { PHOTO_KEY_HEADER } from "./types";

// The workers' page asks the shop. What it throws can be shown to the worker (whyNot).
export async function callShop<T>(photoKey: string, path: string, init: { method?: string; body?: Blob; signal?: AbortSignal } = {}): Promise<T> {
  const response = await fetch(path, { ...init, headers: { [PHOTO_KEY_HEADER]: photoKey } });
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? "Something went wrong. Try again.");
  return body;
}

// A phone without a connection says so with a TypeError.
export const whyNot = (failure: unknown): string =>
  failure instanceof TypeError ? "No connection. Check the internet and try again." : failure instanceof Error ? failure.message : "Something went wrong. Try again.";
