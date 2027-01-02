"use client";

import { useActionState } from "react";
import type { ShopSettings } from "@/shop/settings";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { NativeCheckbox } from "@/components/admin/native-checkbox";
import { SaveBar } from "@/components/admin/page-header";
import { Section } from "@/components/admin/section";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

const DAYS = [
  ["mon", "Mon"],
  ["tue", "Tue"],
  ["wed", "Wed"],
  ["thu", "Thu"],
  ["fri", "Fri"],
  ["sat", "Sat"],
  ["sun", "Sun"],
] as const;

const hours = Array.from({ length: 25 }, (_, hour) => hour);
const hourLabel = (hour: number) => (hour === 24 ? "midnight" : `${hour % 12 === 0 ? 12 : hour % 12}${hour < 12 ? "am" : "pm"}`);

export function ShopForm({ settings, action }: { settings: ShopSettings; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-10">
      <Section title="Identity">
        <FieldGroup className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="shop-name">Shop name</FieldLabel>
            <Input id="shop-name" name="shopName" defaultValue={settings.shopName} maxLength={80} />
          </Field>
          <Field>
            <FieldLabel htmlFor="shop-bot-name">Assistant name (optional)</FieldLabel>
            <Input id="shop-bot-name" name="botName" defaultValue={settings.botName} maxLength={40} placeholder="e.g. Sana" />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="shop-about">About the shop</FieldLabel>
            <Textarea id="shop-about" name="about" defaultValue={settings.about} rows={3} maxLength={800} placeholder="What you sell, since when, what makes you different." />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="shop-address">Address / pickup location</FieldLabel>
            <Textarea id="shop-address" name="address" defaultValue={settings.address} rows={2} maxLength={400} />
          </Field>
        </FieldGroup>
      </Section>

      <Section title="Opening hours (Pakistan time)" description="When a customer asks for a person outside these hours, the bot tells them when the team is back.">
        <FieldGroup>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="shop-open">Opens</FieldLabel>
              <NativeSelect id="shop-open" name="openHour" defaultValue={settings.openHour} className="w-full">
                {hours.slice(0, 24).map((hour) => (
                  <NativeSelectOption key={hour} value={hour}>{hourLabel(hour)}</NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="shop-close">Closes</FieldLabel>
              <NativeSelect id="shop-close" name="closeHour" defaultValue={settings.closeHour} className="w-full">
                {hours.slice(1).map((hour) => (
                  <NativeSelectOption key={hour} value={hour}>{hourLabel(hour)}</NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <FieldSet>
            <FieldLegend variant="label">Closed on</FieldLegend>
            <div className="flex flex-wrap gap-x-5 gap-y-3 pointer-coarse:gap-y-6">
              {DAYS.map(([key, label]) => (
                <Field key={key} orientation="horizontal" className="w-auto">
                  <NativeCheckbox id={`shop-closed-${key}`} name={`closed_${key}`} defaultChecked={settings.closedDays.includes(key)} />
                  <FieldLabel htmlFor={`shop-closed-${key}`} className="font-normal">{label}</FieldLabel>
                </Field>
              ))}
            </div>
          </FieldSet>
        </FieldGroup>
      </Section>

      <Section title="Policies the bot may quote" description="Leave empty if unsure — the bot then says a team member will confirm, instead of guessing.">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="shop-delivery">Delivery</FieldLabel>
            <Textarea id="shop-delivery" name="delivery" defaultValue={settings.delivery} rows={3} maxLength={1200} placeholder="Cities, charges, how many days, courier." />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="shop-fee">Delivery charge (Rs, optional)</FieldLabel>
              <Input id="shop-fee" name="deliveryFeePkr" inputMode="numeric" defaultValue={settings.deliveryFeePkr ?? ""} placeholder="e.g. 250" aria-describedby="shop-fee-help" />
              <FieldDescription id="shop-fee-help">Shown on the website and quoted by the bot. 0 means free; empty means no charge is shown.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="shop-free-from">Free delivery from (Rs, optional)</FieldLabel>
              <Input id="shop-free-from" name="freeDeliveryFromPkr" inputMode="numeric" defaultValue={settings.freeDeliveryFromPkr ?? ""} placeholder="e.g. 5000" aria-describedby="shop-free-from-help" />
              <FieldDescription id="shop-free-from-help">Orders worth this much ship free. Shown on the website and quoted by the bot.</FieldDescription>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="shop-payment">Payment</FieldLabel>
            <Textarea id="shop-payment" name="payment" defaultValue={settings.payment} rows={2} maxLength={800} placeholder="Cash on delivery? Bank transfer, JazzCash, Easypaisa?" aria-describedby="shop-payment-help" />
            <FieldDescription id="shop-payment-help">Shown on the website and quoted by the bot. If the bot takes orders (below), say here what it does: buyers pay before you dispatch, or the courier if you allow cash on delivery. No account numbers in this box.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="shop-returns">Returns / exchange</FieldLabel>
            <Textarea id="shop-returns" name="returns" defaultValue={settings.returns} rows={3} maxLength={800} placeholder="Within how many days? In what condition? Exchange only, or money back? Who pays the courier?" aria-describedby="shop-returns-help" />
            <FieldDescription id="shop-returns-help">Shown on the website&apos;s page for returns and quoted by the bot. Empty: customers are told to ask.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="shop-other-faq">Other questions customers ask</FieldLabel>
            <Textarea id="shop-other-faq" name="otherFaq" defaultValue={settings.otherFaq} rows={4} maxLength={3000} placeholder="Stitching, custom sizes, wholesale, gift wrapping..." />
          </Field>
        </FieldGroup>
      </Section>

      <Section
        title="Orders in the chat"
        description="The bot asks a buyer for their name, address and phone number, sends the total with your account numbers, and passes the payment screenshot on to you. You check that the money arrived, then dispatch."
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="shop-accounts">Account numbers customers pay to</FieldLabel>
            <Textarea id="shop-accounts" name="paymentAccounts" defaultValue={settings.paymentAccounts} rows={5} maxLength={1000} autoComplete="off" aria-describedby="shop-accounts-help" placeholder={"Bank name\nAccount title\nAccount number or IBAN"} />
            <FieldDescription id="shop-accounts-help">Sent exactly as you write it here, once the order is complete. It isn&apos;t shown on the website or given to the AI.</FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <NativeCheckbox id="shop-takes-orders" name="takesOrders" defaultChecked={settings.takesOrders} />
            <FieldLabel htmlFor="shop-takes-orders" className="font-normal">The bot takes orders and asks for the payment</FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <NativeCheckbox id="shop-check-size" name="checkSizeFirst" defaultChecked={settings.checkSizeFirst} />
            <FieldLabel htmlFor="shop-check-size" className="font-normal">If a piece has no size recorded, my team checks it before the customer pays</FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <NativeCheckbox id="shop-cod" name="cashOnDelivery" defaultChecked={settings.cashOnDelivery} aria-describedby="shop-cod-help" />
            <FieldLabel htmlFor="shop-cod" className="font-normal">Cash on delivery: buyers may pay the courier the full amount when the parcel arrives</FieldLabel>
          </Field>
          <FieldDescription id="shop-cod-help">The bot offers it with the total and asks the buyer to confirm the order. You still confirm it before it goes out. If this is off, the bot tells buyers that your team decides.</FieldDescription>
          <Field className="max-w-md">
            <FieldLabel htmlFor="shop-cod-up-to">Cash on delivery up to (Rs, optional)</FieldLabel>
            <Input id="shop-cod-up-to" name="codUpToPkr" inputMode="numeric" defaultValue={settings.codUpToPkr ?? ""} placeholder="e.g. 10000" aria-describedby="shop-cod-up-to-help" />
            <FieldDescription id="shop-cod-up-to-help">Orders that cost more, delivery included, are paid by transfer first. Empty means no limit.</FieldDescription>
          </Field>
        </FieldGroup>
      </Section>

      <Section title="How the bot should sound">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="shop-tone">Tone notes</FieldLabel>
            <Textarea id="shop-tone" name="toneNotes" defaultValue={settings.toneNotes} rows={3} maxLength={1200} placeholder='e.g. "Call customers bhai/baji, friendly, short, one emoji max."' />
          </Field>
          <Field>
            <FieldLabel htmlFor="shop-examples">Real example chats (the strongest way to sound like you)</FieldLabel>
            <Textarea
              id="shop-examples"
              name="exampleChats"
              defaultValue={settings.exampleChats}
              rows={12}
              maxLength={12_000}
              className="max-h-[32rem]"
              placeholder={"Paste 20–30 real exchanges, one line each, like:\nCustomer: salam, red kurta hai?\nYou: Walaikum assalam! Ji hai, ye dekhein 👇 Size konsa?\n\nDon't include prices — the bot never types prices; cards add them."}
            />
          </Field>
        </FieldGroup>
      </Section>

      <SaveBar>
        <Button type="submit" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Saving…</> : "Save shop info"}</Button>
        <FormStatus state={state} />
      </SaveBar>
    </form>
  );
}
