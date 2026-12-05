"use client";

import { Send } from "lucide-react";
import { useId, useState } from "react";
import { AnchorButton } from "@/components/admin/link-button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { influencerLink, safeDestination } from "@/influencers/links";
import { CopyButton } from "@/components/admin/copy-button";

const OTHER = "other";

// A link to copy, or to send on WhatsApp (the owner picks the chat). The field is there for copying by hand too.
function LinkRow({ link, id, label }: { link: string; id?: string; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input id={id} aria-label={id ? undefined : label} readOnly value={link} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 basis-64 font-mono text-xs" />
      <CopyButton text={link} />
      <AnchorButton variant="outline" size="sm" href={`https://wa.me/?text=${encodeURIComponent(link)}`} target="_blank" rel="noopener noreferrer">
        <Send data-icon="inline-start" aria-hidden="true" /> WhatsApp
        <span className="sr-only">(opens WhatsApp)</span>
      </AnchorButton>
    </div>
  );
}

// The influencer's short link, and a link to any one page (a collection, a drop, a product) that credits them too.
export function LinkBuilder({ origin, code, pages }: { origin: string; code: string; pages: { path: string; label: string }[] }) {
  const id = useId();
  const [choice, setChoice] = useState(pages[0]?.path ?? "/shop");
  const [pasted, setPasted] = useState("");

  const typed = pasted.trim();
  const destination = choice === OTHER ? (typed ? safeDestination(typed, origin) : null) : choice;
  // safeDestination turns a link to another site into the front page; say so rather than quietly doing that.
  const foreign = choice === OTHER && typed !== "" && destination === "/" && ![origin, `${origin}/`, "/"].includes(typed);

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor={`${id}-short`}>Their link</FieldLabel>
        <LinkRow id={`${id}-short`} link={influencerLink(origin, code)} />
        <FieldDescription>Opens the shop&apos;s front page. For their bio, stories and posts.</FieldDescription>
      </Field>

      <Field>
        <FieldLabel htmlFor={`${id}-page`}>Link to one page</FieldLabel>
        <NativeSelect id={`${id}-page`} value={choice} onChange={(event) => setChoice(event.target.value)} className="w-full sm:w-80">
          {pages.map((page) => (
            <NativeSelectOption key={page.path} value={page.path}>
              {page.label}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value="/shop">All products</NativeSelectOption>
          <NativeSelectOption value="/collections">All collections</NativeSelectOption>
          <NativeSelectOption value={OTHER}>Another page: paste its link</NativeSelectOption>
        </NativeSelect>
        {choice === OTHER ? (
          <>
            <Label htmlFor={`${id}-paste`} className="sr-only">Address of a page in your shop</Label>
            <Input id={`${id}-paste`} value={pasted} onChange={(event) => setPasted(event.target.value)} placeholder={`${origin}/product/…`} inputMode="url" autoComplete="off" />
            <FieldDescription>Open the page in your shop, copy its address and paste it here.</FieldDescription>
          </>
        ) : null}
        {foreign ? (
          <p role="alert" className="text-sm text-destructive">That isn&apos;t a link to your shop. Paste the address of one of its pages.</p>
        ) : destination ? (
          <LinkRow link={influencerLink(origin, code, destination)} label="Link to the chosen page" />
        ) : null}
      </Field>
    </FieldGroup>
  );
}
