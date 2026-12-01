"use client";

import { startTransition, useActionState } from "react";
import type { StorefrontSettings } from "@/shop/settings";
import { FormStatus } from "../products/_components/form-status";
import type { ActionState } from "../products/actions";

export function StorefrontForm({ settings, action }: { settings: StorefrontSettings; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form
      className="admin-form"
      action={formAction}
      onSubmit={(event) => {
        // Sent by hand so a rejected save keeps what was typed.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <section className="panel">
        <h2>Front page</h2>
        <div className="field-grid">
          <label className="span-2">
            Announcement bar (empty hides it)
            <input name="announcement" defaultValue={settings.announcement} maxLength={160} placeholder="Free delivery on orders from Rs 8,000" />
          </label>
          <label className="span-2">
            Headline
            <input name="heroTitle" defaultValue={settings.heroTitle} maxLength={80} placeholder="Block print, made to be worn" />
          </label>
          <label className="span-2">
            Text under the headline
            <textarea name="heroText" defaultValue={settings.heroText} rows={2} maxLength={240} />
          </label>
        </div>
        <p className="muted small">The pictures come from products marked as featured.</p>
      </section>

      <section className="panel">
        <h2>Ordering and payment</h2>
        <label className="check">
          <input type="checkbox" name="checkoutEnabled" defaultChecked={settings.checkoutEnabled} /> Take orders online (off: the bag sends customers to WhatsApp)
        </label>
        <label className="check">
          <input type="checkbox" name="codEnabled" defaultChecked={settings.codEnabled} /> Cash on delivery
        </label>
        <div className="field-grid">
          <label className="span-2">
            Bank transfer details (empty hides that option)
            <textarea name="bankDetails" defaultValue={settings.bankDetails} rows={3} maxLength={800} placeholder="Bank, account title, account number or IBAN. Shown after ordering." />
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Contact</h2>
        <div className="field-grid">
          <label>
            WhatsApp number customers may message
            <input name="whatsappNumber" defaultValue={settings.whatsappNumber} inputMode="tel" maxLength={20} placeholder="0300 1234567" />
          </label>
          <label>
            Email
            <input name="email" type="email" defaultValue={settings.email} maxLength={200} />
          </label>
          <label>
            Instagram
            <input name="instagramUrl" type="url" defaultValue={settings.instagramUrl} maxLength={300} placeholder="https://instagram.com/…" />
          </label>
          <label>
            Facebook
            <input name="facebookUrl" type="url" defaultValue={settings.facebookUrl} maxLength={300} placeholder="https://facebook.com/…" />
          </label>
          <label>
            TikTok
            <input name="tiktokUrl" type="url" defaultValue={settings.tiktokUrl} maxLength={300} placeholder="https://tiktok.com/@…" />
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Size guide</h2>
        <div className="field-grid">
          <label className="span-2">
            Shown on every product (empty hides it)
            <textarea name="sizeGuide" defaultValue={settings.sizeGuide} rows={6} maxLength={2000} placeholder={"S: chest 36 in, length 38 in\nM: chest 39 in, length 39 in"} />
          </label>
        </div>
      </section>

      <div className="form-footer sticky-save">
        <button type="submit" disabled={pending}>{pending ? "Saving…" : "Save online store"}</button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
