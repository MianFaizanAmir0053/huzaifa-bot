"use client";

import { useSyncExternalStore } from "react";
import { rowForChest, typedChest } from "@/storefront/chest";
import type { ChestSize, SizeChoice } from "@/storefront/sizes";

// What stands in the box is kept for this visit: phones often reload the page on the way back from WhatsApp, and the
// next piece asks for it too.
const KEY = "chest";
const listeners = new Set<() => void>();
let kept: string | undefined;

function read(): string {
  if (kept === undefined) {
    try {
      kept = window.sessionStorage.getItem(KEY) ?? "";
    } catch {
      kept = "";
    }
  }
  return kept;
}
function write(text: string) {
  kept = text;
  try {
    window.sessionStorage.setItem(KEY, text);
  } catch {
    // Storage switched off: it lasts until the page is reloaded.
  }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useChest() {
  const text = useSyncExternalStore(subscribe, read, () => "");
  return { text, chest: typedChest(text) };
}

type Props = { sizes: ChestSize[]; choices: SizeChoice[]; picked: string | undefined; onPick: (value: string) => void };

// The customer's exact chest. Nobody needs it to order, but it goes into the order, and tells them their size here.
export function ChestBox({ sizes, choices, picked, onPick }: Props) {
  const { text, chest } = useChest();
  const row = chest && rowForChest(sizes, chest.inches);
  const choice = row && choices.find(({ value }) => value === row.value);
  const toPick = choice && choice.state !== "gone" && choice.value !== picked ? choice : undefined;

  const measured = chest && (chest.cm ? `${chest.cm} cm (${chest.inches} in)` : `${chest.inches} in`);
  const note = !chest
    ? text.trim().length > 1
      ? "Please write it in inches, like 42."
      : "Optional, but it gets you the best fit. Measure around the fullest part of your chest."
    : !row
      ? `${measured} is outside our size chart. We check the fit with you on WhatsApp.`
      : !choice
        ? `${measured} is size ${row.size}, and this one doesn't come in it.`
        : choice.state === "gone"
          ? `${measured} is size ${choice.label}, which is sold out right now.`
          : toPick
            ? `${measured} is size ${choice.label} in our chart.`
            : `${measured} fits size ${choice.label}.`;

  return (
    <div className="chest-box">
      <div className="size-head">
        <label htmlFor="chest">Your exact chest size</label>
        <span>Recommended</span>
      </div>
      <div className="chest-row">
        <div className="chest-field">
          <input
            id="chest"
            value={text}
            onChange={(event) => write(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            maxLength={8}
            placeholder="e.g. 42"
            aria-describedby="chest-note"
          />
          <span aria-hidden="true">inches</span>
        </div>
        {toPick ? <button type="button" className="button pick" onClick={() => onPick(toPick.value)}>Pick {toPick.label}</button> : null}
      </div>
      <p id="chest-note" className="size-note" aria-live="polite">{note}</p>
    </div>
  );
}
