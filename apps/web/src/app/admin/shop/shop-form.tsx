"use client";

import { CheckIcon } from "lucide-react";
import { useActionState } from "react";
import type { ShopSettings } from "@/shop/settings";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
const REMINDER_OPTIONS = [30, 60, 120, 240];
const hourLabel = (hour: number) => (hour === 24 ? "midnight" : `${hour % 12 === 0 ? 12 : hour % 12}${hour < 12 ? "am" : "pm"}`);

// A real checkbox in the shadcn look. React resets this form after each save; the Base UI Checkbox keeps its own state
// through a reset while its hidden input goes back, so the next save would post a box the owner can't see.
function NativeCheckbox(props: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <span className="relative inline-flex size-4 shrink-0">
      <input
        type="checkbox"
        className="peer size-4 shrink-0 cursor-pointer appearance-none rounded-[4px] border border-input transition-colors outline-none checked:border-primary checked:bg-primary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:checked:bg-primary"
        {...props}
      />
      <CheckIcon className="pointer-events-none absolute inset-0 m-auto hidden size-3.5 text-primary-foreground peer-checked:block" aria-hidden="true" />
    </span>
  );
}

export function ShopForm({ settings, action }: { settings: ShopSettings; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle><h2>Identity</h2></CardTitle>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Opening hours (Pakistan time)</h2></CardTitle>
          <CardDescription>When a customer asks for a person outside these hours, the bot tells them when the team is back.</CardDescription>
        </CardHeader>
        <CardContent>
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
              <div className="flex flex-wrap gap-x-5 gap-y-3">
                {DAYS.map(([key, label]) => (
                  <Field key={key} orientation="horizontal" className="w-auto">
                    <NativeCheckbox id={`shop-closed-${key}`} name={`closed_${key}`} defaultChecked={settings.closedDays.includes(key)} />
                    <FieldLabel htmlFor={`shop-closed-${key}`} className="font-normal">{label}</FieldLabel>
                  </Field>
                ))}
              </div>
            </FieldSet>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Policies the bot may quote</h2></CardTitle>
          <CardDescription>Leave empty if unsure — the bot then says a team member will confirm, instead of guessing.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="shop-delivery">Delivery</FieldLabel>
              <Textarea id="shop-delivery" name="delivery" defaultValue={settings.delivery} rows={3} maxLength={1200} placeholder="Cities, charges, how many days, courier." />
            </Field>
            <Field>
              <FieldLabel htmlFor="shop-payment">Payment</FieldLabel>
              <Textarea id="shop-payment" name="payment" defaultValue={settings.payment} rows={2} maxLength={800} placeholder="Cash on delivery? Bank transfer, JazzCash, Easypaisa?" />
            </Field>
            <Field>
              <FieldLabel htmlFor="shop-returns">Returns / exchange</FieldLabel>
              <Textarea id="shop-returns" name="returns" defaultValue={settings.returns} rows={2} maxLength={800} />
            </Field>
            <Field>
              <FieldLabel htmlFor="shop-other-faq">Other questions customers ask</FieldLabel>
              <Textarea id="shop-other-faq" name="otherFaq" defaultValue={settings.otherFaq} rows={4} maxLength={3000} placeholder="Stitching, custom sizes, wholesale, gift wrapping..." />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Orders in WhatsApp</h2></CardTitle>
          <CardDescription>
            The bot collects the items, name, phone number and address, shows the customer a summary with prices, and sends you the order
            once they confirm it. You then confirm, ship or cancel it under Orders. Stock is only taken when you confirm.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field orientation="horizontal">
              <NativeCheckbox id="shop-orders" name="ordersEnabled" defaultChecked={settings.ordersEnabled} />
              <FieldLabel htmlFor="shop-orders" className="font-normal">Let the bot take orders (off: it passes buyers to you)</FieldLabel>
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="shop-fee">Delivery charge (Rs)</FieldLabel>
                <Input id="shop-fee" name="deliveryFeePkr" inputMode="numeric" defaultValue={settings.deliveryFeePkr ?? ""} placeholder="e.g. 250 — empty: you confirm it" />
              </Field>
              <Field>
                <FieldLabel htmlFor="shop-free-from">Free delivery from (Rs, optional)</FieldLabel>
                <Input id="shop-free-from" name="freeDeliveryFromPkr" inputMode="numeric" defaultValue={settings.freeDeliveryFromPkr ?? ""} placeholder="e.g. 5000" />
              </Field>
              <Field>
                <FieldLabel htmlFor="shop-reminder">Remind a customer who didn&apos;t confirm</FieldLabel>
                <NativeSelect id="shop-reminder" name="cartReminderMinutes" defaultValue={settings.cartReminderMinutes ?? ""} className="w-full">
                  <NativeSelectOption value="">Never</NativeSelectOption>
                  {[...new Set([...REMINDER_OPTIONS, ...(settings.cartReminderMinutes ? [settings.cartReminderMinutes] : [])])]
                    .sort((a, b) => a - b)
                    .map((minutes) => (
                      <NativeSelectOption key={minutes} value={minutes}>
                        {minutes % 60 === 0 ? `After ${minutes / 60} hour${minutes === 60 ? "" : "s"}` : `After ${minutes} minutes`}
                      </NativeSelectOption>
                    ))}
                </NativeSelect>
              </Field>
            </div>
            <Field orientation="horizontal">
              <NativeCheckbox id="shop-follow-ups" name="ownerFollowUps" defaultChecked={settings.ownerFollowUps} />
              <FieldLabel htmlFor="shop-follow-ups" className="font-normal">
                Message me about carts that went quiet and orders waiting for my confirmation
              </FieldLabel>
            </Field>
            <FieldDescription>
              A customer gets one short reminder per summary, only during opening hours (never at night) and within a day of their last message.
              Needs the database migration 202610060001_order_followups.sql.
            </FieldDescription>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>How the bot should sound</h2></CardTitle>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background px-4 py-3 md:-mx-6 md:px-6">
        <Button type="submit" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Saving…</> : "Save shop info"}</Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
