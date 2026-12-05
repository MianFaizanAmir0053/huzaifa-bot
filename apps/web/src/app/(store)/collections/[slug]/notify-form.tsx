"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect } from "react";
import type { NotifyState } from "./actions";

type Action = (state: NotifyState, formData: FormData) => Promise<NotifyState>;

export function NotifyForm({ action }: { action: Action }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, {});

  // It opened while they were typing: show the collection.
  useEffect(() => {
    if (state.opened) router.refresh();
  }, [state.opened, router]);

  if (state.joined) {
    return (
      <p className="notice drop-joined" role="status">
        <strong>You&apos;re on the list.</strong> We&apos;ll message {state.joined} on WhatsApp when it opens.
      </p>
    );
  }

  return (
    <form
      className="drop-form"
      action={formAction}
      onSubmit={(event) => {
        // Sent by hand so a rejected try keeps what was typed.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <div className="trap" aria-hidden="true">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div className="field">
        <label htmlFor="drop-phone">WhatsApp number</label>
        <input id="drop-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} placeholder="0300 1234567" aria-describedby="drop-phone-hint" />
        <p id="drop-phone-hint" className="field-hint">One message when it opens. Nothing else.</p>
      </div>
      <div className="field">
        <label htmlFor="drop-name">Your name <span className="optional">(optional)</span></label>
        <input id="drop-name" name="name" autoComplete="given-name" maxLength={60} />
      </div>
      <div aria-live="assertive">
        {state.error ? <p className="notice error">{state.error}</p> : state.opened ? <p className="notice">It&apos;s open now! Loading the collection…</p> : null}
      </div>
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Tell me on WhatsApp"}</button>
    </form>
  );
}
