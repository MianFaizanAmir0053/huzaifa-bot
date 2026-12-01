"use client";

import { useActionState } from "react";
import { trackOrder, type TrackState } from "./actions";

export function TrackForm() {
  const [state, action, pending] = useActionState<TrackState, FormData>(trackOrder, {});
  return (
    <form action={action} className="checkout-form">
      <div className="field">
        <label htmlFor="number">Order number</label>
        <input id="number" name="number" inputMode="numeric" required maxLength={20} placeholder="1024" />
      </div>
      <div className="field">
        <label htmlFor="phone">Mobile number</label>
        <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} placeholder="0300 1234567" />
      </div>
      <div aria-live="assertive">{state.error ? <p className="notice error">{state.error}</p> : null}</div>
      <button type="submit" className="button" disabled={pending}>{pending ? "Looking…" : "Find my order"}</button>
    </form>
  );
}
