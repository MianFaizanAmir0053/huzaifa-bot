"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { formatRs } from "@/storefront/types";
import { bagMessage } from "../_components/bag-drawer";
import { BagLines } from "../_components/bag-lines";
import { clearBag, newId, track, useBag, useHydrated } from "../_components/shopper";
import { useQuote } from "../_components/use-quote";
import { placeOrder, type CheckoutState } from "./actions";

const DETAILS_KEY = "huzaifa-details-v1";
const REMEMBERED = ["name", "phone", "email", "address", "city"] as const;
type Remembered = Partial<Record<(typeof REMEMBERED)[number], string>>;

function savedDetails(): Remembered {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(DETAILS_KEY) ?? "{}");
    return value && typeof value === "object" ? (value as Remembered) : {};
  } catch {
    return {};
  }
}

function Field({
  name,
  label,
  error,
  hint,
  defaultValue,
  multiline,
  ...input
}: {
  name: string;
  label: string;
  error?: string;
  hint?: string;
  defaultValue?: string;
  multiline?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "defaultValue">) {
  const described = [error ? `${name}-error` : "", hint ? `${name}-hint` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {multiline ? (
        <textarea id={name} name={name} rows={3} defaultValue={defaultValue} aria-invalid={error ? true : undefined} aria-describedby={described} maxLength={input.maxLength} autoComplete={input.autoComplete} required={input.required} />
      ) : (
        <input id={name} name={name} defaultValue={defaultValue} aria-invalid={error ? true : undefined} aria-describedby={described} {...input} />
      )}
      {hint ? <p id={`${name}-hint`} className="field-hint">{hint}</p> : null}
      {error ? <p id={`${name}-error`} className="field-error">{error}</p> : null}
    </div>
  );
}

export function CheckoutForm(props: { enabled: boolean; cod: boolean; bankTransfer: boolean; paymentNote: string; whatsappNumber: string }) {
  const hydrated = useHydrated();
  const lines = useBag();
  // Once an order is placed the bag empties; the form must stay until the order page opens.
  const [placed, setPlaced] = useState(false);
  if (!hydrated) return <p className="checkout-wait">Loading your bag…</p>;
  if (!lines.length && !placed) {
    return (
      <div className="empty-shop">
        <h2>Your bag is empty</h2>
        <p>Add something you like and come back here to order it.</p>
        <Link href="/shop" className="button">Browse the shop</Link>
      </div>
    );
  }
  return <Form {...props} onPlaced={() => setPlaced(true)} placed={placed} />;
}

function Form({ enabled, cod, bankTransfer, paymentNote, whatsappNumber, onPlaced, placed }: Parameters<typeof CheckoutForm>[0] & { onPlaced: () => void; placed: boolean }) {
  const router = useRouter();
  const lines = useBag();
  const [state, formAction, pending] = useActionState<CheckoutState, FormData>(placeOrder, {});
  const { quote, failed, loading } = useQuote(lines, lines.length > 0, state.refreshCart ?? 0);
  const [details] = useState(savedDetails);
  // Stays the same when a request is retried, so one checkout can only ever become one order.
  const [token] = useState(newId);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => track("begin_checkout"), []);

  useEffect(() => {
    if (!state.order) return;
    onPlaced();
    track("purchase");
    clearBag();
    router.replace(`/order/${state.order.token}?new=1`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per placed order
  }, [state.order]);

  useEffect(() => {
    if (state.errors) form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state.errors]);

  if (placed) return <p className="checkout-wait" role="status">Order placed. Opening it…</p>;

  const sellable = quote?.lines.filter((line) => line.problem !== "sold_out") ?? [];
  const blocked = !quote || loading || sellable.length === 0 || sellable.length !== quote.lines.length;
  const payments = [cod ? { value: "cod", label: "Cash on delivery", note: "Pay the rider when your parcel arrives." } : null, bankTransfer ? { value: "bank_transfer", label: "Bank transfer", note: "We show the account after you order. Your parcel leaves once the payment arrives." } : null].filter((payment) => payment !== null);

  return (
    <div className="checkout-grid">
      {enabled && payments.length ? (
        <form
          ref={form}
          className="checkout-form"
          noValidate
          onSubmit={(event) => {
            // Sent by hand rather than as the form's action: React would empty the fields after a failed attempt.
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            try {
              localStorage.setItem(DETAILS_KEY, JSON.stringify(Object.fromEntries(REMEMBERED.map((name) => [name, String(data.get(name) ?? "")]))));
            } catch {
              // Not remembered; nothing else changes.
            }
            startTransition(() => formAction(data));
          }}
        >
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="cart" value={JSON.stringify(sellable.map((line) => ({ productId: line.productId, size: line.size, quantity: line.quantity })))} />
          <input type="hidden" name="expected" value={quote?.itemsTotalPkr ?? 0} />
          <div className="trap" aria-hidden="true">
            <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
          </div>

          <fieldset>
            <legend>Where should it go?</legend>
            <Field name="name" label="Full name" autoComplete="name" maxLength={120} required defaultValue={details.name} error={state.errors?.name} />
            <Field name="phone" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} required placeholder="0300 1234567" defaultValue={details.phone} error={state.errors?.phone} hint="We confirm your order and send updates here, on WhatsApp if you have it." />
            <Field name="address" label="Address" multiline autoComplete="street-address" maxLength={400} required defaultValue={details.address} error={state.errors?.address} hint="House, street and area. A landmark helps the rider." />
            <Field name="city" label="City" autoComplete="address-level2" maxLength={80} required defaultValue={details.city} error={state.errors?.city} />
            <Field name="email" label="Email (optional)" type="email" autoComplete="email" maxLength={320} defaultValue={details.email} error={state.errors?.email} />
            <Field name="note" label="Note for the shop (optional)" multiline maxLength={400} />
          </fieldset>

          <fieldset>
            <legend>How do you want to pay?</legend>
            <div className="pay-options">
              {payments.map((payment, index) => (
                <label key={payment.value}>
                  <input type="radio" name="payment" value={payment.value} defaultChecked={index === 0} />
                  <span><strong>{payment.label}</strong>{payment.note}</span>
                </label>
              ))}
            </div>
            {paymentNote ? <p className="field-hint pre">{paymentNote}</p> : null}
            {state.errors?.payment ? <p className="field-error">{state.errors.payment}</p> : null}
          </fieldset>

          <div aria-live="assertive">{state.error ? <p className="notice error">{state.error}</p> : null}</div>
          <button type="submit" className="button wide" disabled={pending || blocked}>
            {pending ? "Placing your order…" : quote ? `Place order, ${formatRs(quote.totalPkr)}` : "Place order"}
          </button>
          {quote && !loading && sellable.length !== quote.lines.length ? <p className="field-error">Remove what&apos;s sold out to continue.</p> : null}
        </form>
      ) : (
        <div className="checkout-form">
          <p className="notice">Online ordering is switched off right now.</p>
          {whatsappNumber && quote && sellable.length ? (
            <a className="button wide" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(bagMessage(quote))}`} target="_blank" rel="noreferrer">Order on WhatsApp instead</a>
          ) : null}
        </div>
      )}

      <aside className="checkout-summary" aria-label="Order summary">
        <h2>Your order</h2>
        {quote ? (
          <>
            <BagLines quote={quote} lines={lines} busy={loading} />
            {failed ? <p className="notice error">We couldn&apos;t refresh your bag. Check your connection.</p> : null}
            <dl className="totals">
              <div><dt>Items</dt><dd>{formatRs(quote.itemsTotalPkr)}</dd></div>
              <div><dt>Delivery</dt><dd>{quote.deliveryFeePkr === null ? "We confirm it with you" : quote.deliveryFeePkr === 0 ? "Free" : formatRs(quote.deliveryFeePkr)}</dd></div>
              <div className="grand"><dt>Total</dt><dd>{formatRs(quote.totalPkr)}</dd></div>
            </dl>
          </>
        ) : (
          <p>{failed ? "We couldn't load your bag. Check your connection and reload." : "Loading your bag…"}</p>
        )}
      </aside>
    </div>
  );
}
