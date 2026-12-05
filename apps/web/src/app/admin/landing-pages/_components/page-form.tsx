"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { DROPS_MIGRATION } from "@/landing/drops";
import type { LandingPage, PickerProduct, PublishMode } from "@/landing/pages";
import { ProductPicker } from "./product-picker";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

const MODES: { value: PublishMode; label: string; hint: string; dropHint: string }[] = [
  { value: "draft", label: "Draft", hint: "Only you can open it, while signed in.", dropHint: "Only you can open it, while signed in. Its pieces stay hidden." },
  { value: "live", label: "Live now", hint: "Anyone with the link can open it.", dropHint: "Open: its pieces are in the store like any collection." },
  {
    value: "scheduled",
    label: "Scheduled",
    hint: "Goes live by itself at the time you pick (Pakistan time).",
    dropHint: "Until the time you pick (Pakistan time), the link shows a countdown and takes WhatsApp numbers. Then it opens by itself.",
  },
];

function Counter({ value, max }: { value: string; max: number }) {
  return <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{value.length}/{max}</span>;
}

// `initialMode` and `scheduledAt` come from the server, so the first render matches it exactly. `dropsReady`: the
// drops migration is applied.
export function PageForm({
  page,
  products,
  initialMode,
  scheduledAt,
  dropsReady,
  action,
}: {
  page: LandingPage;
  products: PickerProduct[];
  initialMode: PublishMode;
  scheduledAt: string;
  dropsReady: boolean;
  action: Action;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});
  const [mode, setMode] = useState<PublishMode>(initialMode);
  const [isDrop, setIsDrop] = useState(page.isDrop);
  const [seo, setSeo] = useState(page.seoDescription);
  const [eyebrow, setEyebrow] = useState(page.eyebrow);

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
          <CardTitle><h2>Page</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
              <Input id={`${id}-title`} name="title" defaultValue={page.title} required maxLength={80} placeholder="Eid Collection 2027" />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-slug`}>Address</FieldLabel>
              <div className="flex items-center rounded-lg border bg-muted/40 pl-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <span className="shrink-0 text-sm text-muted-foreground">/collections/</span>
                <Input
                  id={`${id}-slug`}
                  name="slug"
                  defaultValue={page.slug}
                  maxLength={60}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  title="Lowercase letters, digits and single dashes"
                  className="border-0 bg-transparent pl-0.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
                />
              </div>
              <FieldDescription>Lowercase letters, digits and dashes. Leave it empty to make it from the title. Changing it breaks links you already shared.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-eyebrow`}>
                Small line above the title <Counter value={eyebrow} max={40} />
              </FieldLabel>
              <Input id={`${id}-eyebrow`} name="eyebrow" value={eyebrow} onChange={(event) => setEyebrow(event.target.value)} maxLength={40} placeholder="New season · Eid 2027" />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-intro`}>Text</FieldLabel>
              <Textarea id={`${id}-intro`} name="intro" defaultValue={page.intro} rows={5} maxLength={2000} placeholder="What makes this collection special: fabrics, colours, the occasion. A blank line starts a new paragraph." />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Products</h2></CardTitle>
          <CardDescription>
            {isDrop ? "Shown in this order once the drop opens. " : "Shown in this order. "}
            The store moves sold-out pieces to the end and leaves out drafts and archived products.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProductPicker products={products} initialIds={page.productIds} hiding={isDrop && mode !== "live"} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Publishing</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <input type="hidden" name="publishMode" value={mode} />
            <RadioGroup value={mode} onValueChange={(value) => setMode(value as PublishMode)} aria-label="Who can open the page">
              {MODES.map((option) => (
                <Field key={option.value} orientation="horizontal">
                  <RadioGroupItem id={`${id}-mode-${option.value}`} value={option.value} />
                  <FieldLabel htmlFor={`${id}-mode-${option.value}`} className="flex flex-col items-start gap-0.5 font-normal">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-sm text-muted-foreground">{isDrop ? option.dropHint : option.hint}</span>
                  </FieldLabel>
                </Field>
              ))}
            </RadioGroup>
            {mode === "scheduled" ? (
              <Field className="max-w-xs">
                <FieldLabel htmlFor={`${id}-at`}>Goes live at</FieldLabel>
                <Input id={`${id}-at`} name="publishAt" type="datetime-local" required defaultValue={scheduledAt} />
              </Field>
            ) : null}
            <Field orientation="horizontal">
              <Checkbox id={`${id}-drop`} name="isDrop" checked={isDrop} onCheckedChange={(checked) => setIsDrop(checked)} disabled={!dropsReady && !isDrop} />
              <FieldLabel htmlFor={`${id}-drop`} className="flex flex-col items-start gap-0.5 font-normal">
                <span className="font-medium">Make it a drop</span>
                <span className="text-sm text-muted-foreground">
                  {dropsReady
                    ? "Its pieces stay hidden from the whole store and the WhatsApp bot until it opens. Schedule it, and the link shows a countdown where people can leave their WhatsApp number to hear when it opens."
                    : `Drops need the database migration ${DROPS_MIGRATION}. Apply it in Supabase to switch them on.`}
                </span>
              </FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Checkbox id={`${id}-featured`} name="featured" defaultChecked={page.featured} />
              <FieldLabel htmlFor={`${id}-featured`} className="flex flex-col items-start gap-0.5 font-normal">
                <span className="font-medium">Feature it</span>
                <span className="text-sm text-muted-foreground">
                  {isDrop
                    ? "Shows it on the store's front page during the countdown and after it opens, and in the menu once it's open."
                    : "Shows the page on the store's front page and in the menu while it's live."}
                </span>
              </FieldLabel>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>Search and sharing</h2></CardTitle>
          <CardDescription>The cover photo is the picture in link previews on WhatsApp, Instagram and Facebook.</CardDescription>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel htmlFor={`${id}-seo`}>
              Description <Counter value={seo} max={160} />
            </FieldLabel>
            <Textarea id={`${id}-seo`} name="seoDescription" value={seo} onChange={(event) => setSeo(event.target.value)} rows={2} maxLength={160} />
            <FieldDescription>One or two sentences for Google and link previews. Empty uses the start of the text.</FieldDescription>
          </Field>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background px-4 py-3 md:-mx-6 md:px-6">
        <Button type="submit" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Saving…</> : "Save page"}</Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
