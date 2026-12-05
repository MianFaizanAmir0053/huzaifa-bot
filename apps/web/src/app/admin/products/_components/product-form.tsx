"use client";

import { useActionState, useId } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

type ProductFormDefaults = {
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  styleTags: string[];
  aliases: string[];
  pricePkr: number | null;
  compareAtPricePkr: number | null;
  featured: boolean;
  styleGroup: string | null;
};

const emptyProduct: ProductFormDefaults = {
  sku: "",
  name: "",
  description: "",
  category: "",
  color: null,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: null,
  compareAtPricePkr: null,
  featured: false,
  styleGroup: null,
};

export function ProductForm({
  action,
  defaults = emptyProduct,
  submitLabel,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  defaults?: ProductFormDefaults;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const id = useId();
  const fieldId = (name: string) => `${id}-${name}`;

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FieldGroup className="grid gap-5 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={fieldId("sku")}>SKU</FieldLabel>
          <Input id={fieldId("sku")} name="sku" defaultValue={defaults.sku} required maxLength={64} autoCapitalize="characters" />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("price")}>Price (PKR)</FieldLabel>
          <Input id={fieldId("price")} name="pricePkr" defaultValue={defaults.pricePkr ?? ""} required inputMode="numeric" pattern="[0-9,]*" placeholder="4500" />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("was")}>Was price (PKR, optional)</FieldLabel>
          <Input
            id={fieldId("was")}
            name="compareAtPricePkr"
            defaultValue={defaults.compareAtPricePkr ?? ""}
            inputMode="numeric"
            pattern="[0-9,]*"
            aria-describedby={fieldId("was-hint")}
          />
          <FieldDescription id={fieldId("was-hint")}>Shown crossed out in the store. Must be higher than the price.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("group")}>Colour group (optional)</FieldLabel>
          <Input
            id={fieldId("group")}
            name="styleGroup"
            defaultValue={defaults.styleGroup ?? ""}
            maxLength={64}
            autoCapitalize="characters"
            aria-describedby={fieldId("group-hint")}
          />
          <FieldDescription id={fieldId("group-hint")}>Give the same design in different colours the same group code and the store links them.</FieldDescription>
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor={fieldId("name")}>Name</FieldLabel>
          <Input id={fieldId("name")} name="name" defaultValue={defaults.name} required maxLength={160} />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("category")}>Category</FieldLabel>
          <Input id={fieldId("category")} name="category" defaultValue={defaults.category} required maxLength={80} placeholder="suits" />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("color")}>Colour</FieldLabel>
          <Input id={fieldId("color")} name="color" defaultValue={defaults.color ?? ""} maxLength={60} />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("material")}>Material</FieldLabel>
          <Input id={fieldId("material")} name="material" defaultValue={defaults.material ?? ""} maxLength={80} />
        </Field>
        <Field>
          <FieldLabel htmlFor={fieldId("tags")}>Style tags</FieldLabel>
          <Input id={fieldId("tags")} name="styleTags" defaultValue={defaults.styleTags.join(", ")} placeholder="printed, casual" />
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor={fieldId("aliases")}>Other names customers use</FieldLabel>
          <Input id={fieldId("aliases")} name="aliases" defaultValue={defaults.aliases.join(", ")} placeholder="kurta, shalwar kameez" />
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor={fieldId("description")}>Description</FieldLabel>
          <Textarea id={fieldId("description")} name="description" defaultValue={defaults.description} rows={4} maxLength={4000} className="min-h-24" />
        </Field>
        <Field orientation="horizontal" className="sm:col-span-2">
          {/* A native box: the form posts "on" when it's ticked, and React's reset after a save puts it back correctly. */}
          <input
            id={fieldId("featured")}
            name="featured"
            type="checkbox"
            defaultChecked={defaults.featured}
            className="size-4 shrink-0 cursor-pointer rounded-[4px] accent-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          />
          <FieldLabel htmlFor={fieldId("featured")} className="font-normal">Featured on the store home page</FieldLabel>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
          {pending ? "Saving…" : submitLabel}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
