"use client";

import { startTransition, useActionState } from "react";
import type { StorefrontSettings } from "@/shop/settings";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { SaveBar } from "@/components/admin/page-header";
import { Section } from "@/components/admin/section";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

export function StorefrontForm({ settings, action }: { settings: StorefrontSettings; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form
      className="flex flex-col gap-10"
      action={formAction}
      onSubmit={(event) => {
        // Sent by hand so a rejected save keeps what was typed.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Section title="Front page">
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
          </Field>
        </FieldGroup>
      </Section>

      <Section title="Contact">
        <FieldGroup className="grid gap-5 sm:grid-cols-2">
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="sf-whatsapp">The bot&apos;s WhatsApp number</FieldLabel>
            <Input id="sf-whatsapp" name="whatsappNumber" defaultValue={settings.whatsappNumber} inputMode="tel" maxLength={20} placeholder="0300 1234567" />
            <FieldDescription>Every product&apos;s order button opens a chat with this number, with the piece and size already written: the bot answers and tells your team. Empty hides the buttons.</FieldDescription>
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
      </Section>

      <Section title="Size guide">
        <Field>
          <FieldLabel htmlFor="sf-size-guide">Shown on every product (empty hides it).</FieldLabel>
          <Textarea id="sf-size-guide" name="sizeGuide" defaultValue={settings.sizeGuide} rows={6} maxLength={2000} placeholder={"Shirts and hoodies\nS: chest 35-37 in\nM: chest 38-40 in\n\nJeans\n32: waist 32 in, hip 40 in, length 41 in"} />
          <FieldDescription>One line per size, like the example. Customers pick their size from the chart that fits the piece, on the website and in the chat, and the bot works out shirt sizes from the chest.</FieldDescription>
        </Field>
      </Section>

      <SaveBar>
        <Button type="submit" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Saving…</> : "Save website"}</Button>
        <FormStatus state={state} />
      </SaveBar>
    </form>
  );
}
