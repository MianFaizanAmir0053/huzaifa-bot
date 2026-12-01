"use client";

import { useState, useTransition } from "react";
import { PriceChangeSchema, previewPriceChange } from "@/catalog/admin/bulk-price";
import type { AdminProductSummary } from "@/catalog/admin/product-list";
import { bulkUpdateProducts, type BulkInput, type BulkResult } from "../bulk-actions";
import { FormStatus } from "./form-status";

type Panel = "price" | "delete" | null;

// What can be done to the selected products. The result stays on screen after the selection changes.
export function BulkBar({ selected, onDone }: { selected: AdminProductSummary[]; onDone: (action: BulkInput["action"]) => void }) {
  const [pending, startTransition] = useTransition();
  const [panel, setPanel] = useState<Panel>(null);
  const [result, setResult] = useState<BulkResult>({});
  const [mode, setMode] = useState<"percent" | "amount">("percent");
  const [direction, setDirection] = useState<"up" | "down">("down");
  const [value, setValue] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const ids = selected.map((product) => product.id);
  const count = `${selected.length} product${selected.length === 1 ? "" : "s"}`;
  const typed = Number(value);
  const change = PriceChangeSchema.safeParse({ mode, value: direction === "up" ? typed : -typed });
  const preview = change.success ? previewPriceChange(selected, change.data) : null;

  function run(input: BulkInput) {
    startTransition(async () => {
      let next: BulkResult;
      try {
        next = await bulkUpdateProducts(input);
      } catch {
        next = { error: "Could not reach the server. Try again." };
      }
      setResult(next);
      if (next.error) return;
      setPanel(null);
      setValue("");
      setConfirmText("");
      onDone(input.action);
    });
  }

  function runStatus(action: "publish" | "draft" | "archive" | "feature" | "unfeature", question?: string) {
    if (!question || window.confirm(question)) run({ action, ids });
  }

  return (
    <div className="bulk-area">
      {selected.length ? (
        <section className="bulk-bar" aria-label="Change the selected products">
          <strong>{selected.length} selected</strong>
          <div className="button-row">
            <button type="button" className="secondary" disabled={pending} onClick={() => runStatus("publish", `Publish ${count}? They appear in the store and the bot can offer them.`)}>Publish</button>
            <button type="button" className="secondary" disabled={pending} onClick={() => runStatus("draft", `Move ${count} to draft? They leave the store.`)}>Move to draft</button>
            <button type="button" className="secondary" disabled={pending} onClick={() => runStatus("archive", `Archive ${count}? They leave the store. You can restore them later.`)}>Archive</button>
            <button type="button" className="secondary" disabled={pending} onClick={() => runStatus("feature")}>Mark featured</button>
            <button type="button" className="secondary" disabled={pending} onClick={() => runStatus("unfeature")}>Unmark featured</button>
            <button type="button" className="secondary" disabled={pending} aria-expanded={panel === "price"} onClick={() => setPanel(panel === "price" ? null : "price")}>Change price</button>
            <button type="button" className="danger" disabled={pending} aria-expanded={panel === "delete"} onClick={() => setPanel(panel === "delete" ? null : "delete")}>Delete</button>
          </div>

          {panel === "price" ? (
            <form
              className="bulk-panel"
              onSubmit={(event) => {
                event.preventDefault();
                if (change.success && preview?.changing && window.confirm(`${preview.text}\n\nChange ${preview.changing} price${preview.changing === 1 ? "" : "s"}?`)) run({ action: "price", ids, change: change.data });
              }}
            >
              <div className="bulk-fields">
                <label>
                  Direction
                  <select value={direction} onChange={(event) => setDirection(event.target.value as "up" | "down")}>
                    <option value="down">Lower</option>
                    <option value="up">Raise</option>
                  </select>
                </label>
                <label>
                  By
                  <input value={value} onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={7} placeholder={mode === "percent" ? "10" : "200"} />
                </label>
                <label>
                  Unit
                  <select value={mode} onChange={(event) => setMode(event.target.value as "percent" | "amount")}>
                    <option value="percent">percent</option>
                    <option value="amount">rupees</option>
                  </select>
                </label>
              </div>
              <p className="muted" aria-live="polite">{preview ? preview.text : value && change.error ? change.error.issues[0]?.message : "Prices are rounded to the nearest 10 rupees."}</p>
              <button type="submit" disabled={pending || !preview?.changing}>{pending ? "Changing…" : "Change prices"}</button>
            </form>
          ) : null}

          {panel === "delete" ? (
            <form
              className="bulk-panel"
              onSubmit={(event) => {
                event.preventDefault();
                run({ action: "delete", ids, confirm: confirmText });
              }}
            >
              <p>
                This deletes {count} for good, with their photos, sizes and stock. It can&apos;t be undone. Past orders keep what was bought,
                but confirm or cancel waiting orders for these first. To only hide them, archive them instead.
              </p>
              <label>
                Type DELETE to confirm
                <input value={confirmText} onChange={(event) => setConfirmText(event.target.value)} autoComplete="off" autoCapitalize="characters" maxLength={10} />
              </label>
              <div className="button-row">
                <button type="submit" className="danger" disabled={pending || confirmText.trim().toUpperCase() !== "DELETE"}>{pending ? "Deleting…" : `Delete ${count}`}</button>
                <button type="button" className="secondary" disabled={pending} onClick={() => runStatus("archive", `Archive ${count} instead?`)}>Archive instead</button>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}
      <div className="bulk-result" aria-live="polite">
        {pending ? <p className="muted">Working…</p> : <FormStatus state={result} />}
        {!pending && result.details?.length ? <ul className="bulk-details">{result.details.map((detail) => <li key={detail}>{detail}</li>)}</ul> : null}
      </div>
    </div>
  );
}
