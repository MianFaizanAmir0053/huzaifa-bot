"use client";

import { useActionState, useId, useState } from "react";
import { WhatsAppIcon } from "@/app/(store)/_components/whatsapp-icon";
import { Disclosure } from "@/components/admin/disclosure";
import { FormStatus } from "@/components/admin/form-status";
import { keepInput } from "@/components/admin/keep-input";
import { AnchorButton } from "@/components/admin/link-button";
import { NativeCheckbox } from "@/components/admin/native-checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { acceptButton, howPaid, rupeesFrom, whatFollows, type Money } from "@/orders/money";
import type { Previews, Step } from "@/orders/next";
import type { OrderStatus } from "@/orders/order";
import { formatRs } from "@/storefront/types";
import { SubmitButton, type ConfirmText } from "../../conversations/action-button";
import type { StepState } from "../actions";

export type OrderStepsProps = {
  action: (state: StepState, formData: FormData) => Promise<StepState>;
  number: number;
  status: OrderStatus;
  // They pay the courier.
  cod: boolean;
  // The next step and what its button says; null when there is none, or something is missing for it.
  step: Exclude<Step, "tracking" | "cancel"> | null;
  button: string;
  tracking: string | null;
  money: Money;
  // What the customer reads after each step, with "…" where the team's own words go. Null when the order has no chat.
  previews: (Previews & { bill: string }) | null;
  // When the order last changed, as this page shows it: a step isn't taken by what is no longer so.
  seen: string;
  // Something else comes first, so the next step isn't the page's main button.
  quiet: boolean;
  // They have paid, or say so: the money doesn't go back by itself.
  paid: boolean;
  // They have the total, or wait to hear whether their size is there.
  waiting: boolean;
};

// All steps of an order. It stays in its place while the order moves on, so the result of the last step stays in view.
export function OrderSteps({ action, number, status, cod, step, button, tracking, money, previews, seen, quiet, paid, waiting }: OrderStepsProps) {
  const [state, formAction, pending] = useActionState(action, {});
  const form = { action: formAction, pending, seen };
  const variant = quiet || step === "reopen" ? "secondary" : "default";
  const open = status !== "delivered" && status !== "cancelled";
  const sent = status === "shipped";
  // A new one when the amounts change: the field then starts from what should be there by now.
  const amounts = `${status}-${money.before}-${money.expected}-${money.total}`;
  return (
    <div className="flex flex-col gap-5">
      {step === "accept" ? <PaymentForm key={amounts} {...form} money={money} previews={previews} tell variant={variant} /> : null}
      {step === "dispatch" ? (
        <WrittenForm key={step} {...form} step={step} button={button} field={TRACKING} preview={previews?.dispatch} tell variant={variant}>
          Ring the sale up in Candela at the same time. Otherwise the piece comes back on the website with the next stock update.
        </WrittenForm>
      ) : null}
      {step === "bill" ? <StepForm key={step} {...form} step={step} button={button} text={previews?.bill || null} tell="always" variant={variant} /> : null}
      {step === "deliver" || step === "collect" || step === "reopen" ? <StepForm key={step} {...form} step={step} button={button} text={(step === "deliver" && previews?.deliver) || null} tell={false} variant={variant} /> : null}
      <StepResult state={state} />
      {step === "bill" ? (
        <Disclosure summary="They have paid already" className="bg-muted">
          <PaymentForm key={amounts} {...form} money={money} previews={previews} tell variant="secondary" />
        </Disclosure>
      ) : null}
      {money.confirmed && open && step !== "accept" ? (
        <Disclosure summary="Change what they have paid" className="bg-muted">
          <PaymentForm key={amounts} {...form} money={money} previews={previews} tell={false} variant="secondary" />
        </Disclosure>
      ) : null}
      {sent ? (
        <Disclosure summary="Correct the tracking ID" className="bg-muted">
          <WrittenForm key={tracking} {...form} step="tracking" button="Save and tell them" field={{ ...TRACKING, value: tracking ?? "" }} preview={previews?.tracking} tell variant="secondary" />
        </Disclosure>
      ) : null}
      {open ? (
        <Disclosure summary={sent ? "The parcel came back" : "Cancel this order"} className="bg-muted">
          {paid ? <p className="max-w-[65ch]">Nothing here sends money back. If they paid, do that yourself.</p> : null}
          {sent ? <p className="max-w-[65ch]">Its pieces go back into the stock. Book the return in Candela too, or the next stock update takes them off again.{cod ? " If this customer orders with cash on delivery again, you'll be warned." : ""}</p> : null}
          <WrittenForm
            key={status}
            {...form}
            step="cancel"
            button={sent ? "It came back" : "Cancel order"}
            field={sent ? { ...REASON, placeholder: "The courier couldn't deliver it." } : REASON}
            preview={previews?.cancel}
            tell={paid || waiting || status !== "draft"}
            variant="destructive"
            confirm={{ title: sent ? `Did the parcel of order #${number} come back?` : `Cancel order #${number}?`, cancelLabel: sent ? "No" : "Keep it" }}
          />
        </Disclosure>
      ) : null}
    </div>
  );
}

// What became of a step. When the customer couldn't be told, the message is one tap away from being sent by hand.
export function StepResult({ state }: { state: StepState }) {
  return (
    <div className="flex flex-col items-start gap-3 empty:hidden">
      <FormStatus state={state} />
      {state.whatsapp ? (
        <AnchorButton variant="secondary" href={state.whatsapp} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon size={18} /> Send it from the shop&apos;s WhatsApp
        </AnchorButton>
      ) : null}
    </div>
  );
}

type TextField = { name: "tracking" | "reason"; label: string; placeholder: string; maxLength: number; required: boolean; value?: string };
const TRACKING: TextField = { name: "tracking", label: "Courier and tracking ID", placeholder: "TCS 1234567890", maxLength: 100, required: true };
const REASON: TextField = { name: "reason", label: "Reason", placeholder: "Sorry, this size is sold out.", maxLength: 300, required: false };

// "always": to tell them is the whole step.
type Tell = boolean | "always";
type StepFormProps = {
  action: (formData: FormData) => void;
  pending: boolean;
  seen: string;
  step: Step;
  button: string;
  // What the customer reads. Null when nobody writes to them.
  text: string | null;
  // Whether the box to tell them is ticked to begin with.
  tell: Tell;
  variant: "default" | "secondary" | "destructive";
  confirm?: ConfirmText;
  children?: React.ReactNode;
};

function StepForm({ action, pending, seen, step, button, text, tell, variant, confirm, children }: StepFormProps) {
  return (
    <form action={action} onSubmit={keepInput(action)} className="flex w-full flex-col items-start gap-4 text-foreground">
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="seen" value={seen} />
      {children}
      <TellThem text={text} tell={tell} />
      <SubmitButton label={button} pendingLabel="Saving…" pending={pending} variant={variant} confirm={confirm} />
    </form>
  );
}

// The step "accept": how much of the money is in the shop's account. What the courier collects follows from that, and so
// does what the customer reads.
function PaymentForm({ money, previews, ...form }: Omit<StepFormProps, "step" | "button" | "text"> & { money: Money; previews: OrderStepsProps["previews"] }) {
  const id = useId();
  const [typed, setTyped] = useState(String(money.expected));
  const received = rupeesFrom(typed);
  return (
    <StepForm {...form} step="accept" button={acceptButton(received, money)} text={previews && (received === null ? "" : paidText(received, money.total, previews))}>
      <Field className="max-w-md">
        <FieldLabel htmlFor={id}>Arrived in your account (Rs)</FieldLabel>
        <Input id={id} name="received" value={typed} onChange={(event) => setTyped(event.target.value)} inputMode="numeric" maxLength={14} required autoComplete="off" aria-describedby={`${id}-follows`} />
        <FieldDescription id={`${id}-follows`}>{whatFollows(received, money)}</FieldDescription>
      </Field>
    </StepForm>
  );
}

function paidText(received: number, total: number, previews: Previews): string {
  const paid = howPaid(received, total);
  // What has come, and then what is left.
  return paid === "part" ? previews.part.replace("…", () => formatRs(received)).replace("…", () => formatRs(total - received)) : previews[paid];
}

// A step with a line of the team's own words.
function WrittenForm({ field, preview, children, ...form }: Omit<StepFormProps, "text"> & { field: TextField; preview?: string }) {
  const id = useId();
  const [typed, setTyped] = useState(field.value ?? "");
  return (
    <StepForm {...form} text={preview === undefined ? null : written(preview, typed)}>
      <Field className="max-w-md">
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <Input id={id} name={field.name} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={field.placeholder} maxLength={field.maxLength} required={field.required} autoComplete="off" />
        {children ? <FieldDescription>{children}</FieldDescription> : null}
      </Field>
    </StepForm>
  );
}

// Whether the customer hears of it, and what they read. An empty text is one that isn't known yet.
export function TellThem({ text, tell }: { text: string | null; tell: Tell }) {
  const [notify, setNotify] = useState(Boolean(tell));
  if (text === null) return null;
  return (
    <div className="flex max-w-xl flex-col gap-3">
      {tell === "always" ? null : (
        <label className="flex min-h-6 cursor-pointer items-center gap-3 text-sm">
          <NativeCheckbox name="notify" checked={notify} onChange={(event) => setNotify(event.target.checked)} />
          Tell the customer on WhatsApp
        </label>
      )}
      {notify && text ? (
        <p dir="auto" aria-label="What the customer reads" className="border-l-2 border-input pl-4 text-sm break-words whitespace-pre-wrap text-muted-foreground">
          {withBold(text)}
        </p>
      ) : null}
    </div>
  );
}

// WhatsApp shows *this* in bold.
const withBold = (text: string) => text.split(/\*([^*\n]+)\*/).map((part, index) => (index % 2 ? <strong key={index} className="font-semibold">{part}</strong> : part));

// The message with what was typed in its place. Without a reason that line isn't sent.
function written(preview: string, typed: string): string {
  const words = typed.replace(/\s+/g, " ").trim();
  return words ? preview.replace("…", () => words) : preview.replace("\n…", "");
}
