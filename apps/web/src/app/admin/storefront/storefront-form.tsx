"use client";

import { startTransition, useActionState } from "react";
import type { StorefrontSettings } from "@/shop/settings";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

export function StorefrontForm({ settings, action }: { settings: StorefrontSettings; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form
      className="flex flex-col gap-6"
      action={formAction}
      onSubmit={(event) => {
        // Sent by hand so a rejected save keeps what was typed.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle><h2>Front page</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="sf-announcement">Announcement bar (empty hides it)</FieldLabel>
              <Input id="sf-announcement" name="announcement" defaultValue={settings.announcement} maxLength={160} placeholder="Free delivery on orders from Rs 8,000" />
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-hero-title">Headline</FieldLabel>
              <Input id="sf-hero-title" name="heroTitle" defaultValue={settings.heroTitle} maxLength={80} placeholder="Block print, made to be worn" />
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-hero-text">Text under the headline</FieldLabel>
              <Textarea id="sf-hero-text" name="heroText" defaultValue={settings.heroText} rows={2} maxLength={240} />
              <FieldDescription>The pictures come from products marked as featured.</FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Ordering and payment</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field orientation="horizontal">
              <Checkbox id="sf-checkout" name="checkoutEnabled" defaultChecked={settings.checkoutEnabled} />
              <FieldLabel htmlFor="sf-checkout" className="font-normal">Take orders online (off: the bag sends customers to WhatsApp)</FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="sf-cod" name="codEnabled" defaultChecked={settings.codEnabled} />
              <FieldLabel htmlFor="sf-cod" className="font-normal">Cash on delivery</FieldLabel>
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-bank">Bank transfer details (empty hides that option)</FieldLabel>
              <Textarea id="sf-bank" name="bankDetails" defaultValue={settings.bankDetails} rows={3} maxLength={800} placeholder="Bank, account title, account number or IBAN. Shown after ordering." />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Contact</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="sf-whatsapp">WhatsApp number customers may message</FieldLabel>
              <Input id="sf-whatsapp" name="whatsappNumber" defaultValue={settings.whatsappNumber} inputMode="tel" maxLength={20} placeholder="0300 1234567" />
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-email">Email</FieldLabel>
              <Input id="sf-email" name="email" type="email" defaultValue={settings.email} maxLength={200} />
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-instagram">Instagram</FieldLabel>
              <Input id="sf-instagram" name="instagramUrl" type="url" defaultValue={settings.instagramUrl} maxLength={300} placeholder="https://instagram.com/…" />
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-facebook">Facebook</FieldLabel>
              <Input id="sf-facebook" name="facebookUrl" type="url" defaultValue={settings.facebookUrl} maxLength={300} placeholder="https://facebook.com/…" />
            </Field>
            <Field>
              <FieldLabel htmlFor="sf-tiktok">TikTok</FieldLabel>
              <Input id="sf-tiktok" name="tiktokUrl" type="url" defaultValue={settings.tiktokUrl} maxLength={300} placeholder="https://tiktok.com/@…" />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Size guide</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel htmlFor="sf-size-guide">Shown on every product (empty hides it)</FieldLabel>
            <Textarea id="sf-size-guide" name="sizeGuide" defaultValue={settings.sizeGuide} rows={6} maxLength={2000} placeholder={"S: chest 36 in, length 38 in\nM: chest 39 in, length 39 in"} />
          </Field>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background px-4 py-3 md:-mx-6 md:px-6">
        <Button type="submit" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Saving…</> : "Save online store"}</Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
