"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "../actions";
import { FormStatus } from "./form-status";

export function DeletePanel({ sku, archived, action }: { sku: string; archived: boolean; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [typed, setTyped] = useState("");

  return (
    <details className="panel delete-panel">
      <summary>Delete permanently</summary>
      <p className="muted">
        Deletes this product for good, with its photos, sizes and stock. It can&apos;t be undone. Past orders keep what was bought, but confirm
        or cancel waiting orders for it first.{archived ? "" : " To only hide it, use Archive above: you can restore it later."}
      </p>
      <form action={formAction} className="delete-form">
        <label>
          Type {sku} to confirm
          {/* Controlled, so React's reset of the form after a failed try doesn't clear it. */}
          <input name="confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" maxLength={64} />
        </label>
        <button type="submit" className="danger" disabled={pending || typed.trim().toUpperCase() !== sku.toUpperCase()}>{pending ? "Deleting…" : "Delete permanently"}</button>
        <FormStatus state={state} />
      </form>
    </details>
  );
}
