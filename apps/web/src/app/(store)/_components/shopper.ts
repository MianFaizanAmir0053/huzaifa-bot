"use client";

import { useSyncExternalStore } from "react";
import type { CartLine } from "@/storefront/types";

// What this browser remembers: the bag, saved items and a random visit id. Shared by every open tab.

const BAG_KEY = "huzaifa-bag-v1";
const SAVED_KEY = "huzaifa-saved-v1";
const SESSION_KEY = "huzaifa-visit";
const MAX_QUANTITY = 10;
const MAX_LINES = 20;

const EMPTY_LINES: CartLine[] = [];
const EMPTY_SAVED: string[] = [];

let lines: CartLine[] | undefined;
let saved: string[] | undefined;
const listeners = new Set<() => void>();

function read<T>(key: string, valid: (value: unknown) => value is T, fallback: T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

const isLines = (value: unknown): value is CartLine[] =>
  Array.isArray(value) &&
  value.every((line) => typeof line?.productId === "string" && typeof line?.size === "string" && Number.isInteger(line?.quantity) && line.quantity > 0);
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the bag still works until the tab is closed.
  }
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === BAG_KEY) lines = undefined;
  else if (event.key === SAVED_KEY) saved = undefined;
  else if (event.key === null) lines = saved = undefined;
  else return;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

const getLines = () => (lines ??= read(BAG_KEY, isLines, EMPTY_LINES));
const getSaved = () => (saved ??= read(SAVED_KEY, isStrings, EMPTY_SAVED));

export function useBag(): CartLine[] {
  return useSyncExternalStore(subscribe, getLines, () => EMPTY_LINES);
}

export function useSaved(): string[] {
  return useSyncExternalStore(subscribe, getSaved, () => EMPTY_SAVED);
}

// False while rendering on the server and during hydration, when the bag isn't known yet.
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

const same = (line: CartLine, productId: string, size: string) => line.productId === productId && line.size === size;

export function addToBag(productId: string, size: string, quantity: number): void {
  const current = getLines();
  const existing = current.find((line) => same(line, productId, size));
  lines = existing
    ? current.map((line) => (line === existing ? { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity + quantity) } : line))
    : [...current, { productId, size, quantity: Math.min(MAX_QUANTITY, quantity) }].slice(-MAX_LINES);
  write(BAG_KEY, lines);
}

export function setQuantity(productId: string, size: string, quantity: number): void {
  lines = quantity < 1 ? getLines().filter((line) => !same(line, productId, size)) : getLines().map((line) => (same(line, productId, size) ? { ...line, quantity: Math.min(MAX_QUANTITY, quantity) } : line));
  write(BAG_KEY, lines);
}

export function clearBag(): void {
  lines = [];
  write(BAG_KEY, lines);
}

export function toggleSaved(sku: string): void {
  const current = getSaved();
  saved = current.includes(sku) ? current.filter((item) => item !== sku) : [sku, ...current].slice(0, 100);
  write(SAVED_KEY, saved);
}

// ---- Bag drawer ----

let openBag: (() => void) | undefined;
export function registerBagDrawer(open: () => void): () => void {
  openBag = open;
  return () => {
    if (openBag === open) openBag = undefined;
  };
}
export function showBag(): void {
  openBag?.();
}

// ---- Visit counting ----

// crypto.randomUUID only exists on https and localhost; a phone testing over plain http needs the long way.
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type EventType = "visit" | "view_product" | "add_to_cart" | "begin_checkout" | "purchase";

export function track(type: EventType, productId?: string): void {
  try {
    let session = sessionStorage.getItem(SESSION_KEY);
    if (!session) {
      session = newId();
      sessionStorage.setItem(SESSION_KEY, session);
      if (type !== "visit") track("visit");
    }
    const body = JSON.stringify({ session, type, productId: productId ?? null });
    void fetch("/api/store/events", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
  } catch {
    // Counting visits must never get in a customer's way.
  }
}

// Counted once per browser session.
export function trackVisit(): void {
  try {
    if (!sessionStorage.getItem(SESSION_KEY)) track("visit");
  } catch {
    // No storage, no visit counting.
  }
}
