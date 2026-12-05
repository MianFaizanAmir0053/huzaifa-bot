"use client";

import { startTransition, useActionState, useId } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { LinkButton } from "@/components/admin/link-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CODE_MAX, type Influencer } from "@/influencers/links";

// Adding an influencer (no influencer yet) or changing one. The code may be left empty when adding: it is made
// from the name.
export function InfluencerForm({ influencer, action }: { influencer?: Influencer; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});
  const adding = !influencer;

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        // Sent by hand so a rejected try keeps what was typed.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Card>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input id={`${id}-name`} name="name" required maxLength={80} defaultValue={influencer?.name} placeholder="Ayesha Khan" autoFocus={adding} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-code`}>{adding ? "Code (optional)" : "Code"}</FieldLabel>
              <div className="flex items-center rounded-lg border bg-muted/40 pl-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <span className="shrink-0 text-sm text-muted-foreground">/r/</span>
                <Input
                  id={`${id}-code`}
                  name="code"
                  required={!adding}
                  maxLength={CODE_MAX + 5}
                  defaultValue={influencer?.code}
                  placeholder="ayesha"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby={`${id}-code-hint`}
                  className="border-0 bg-transparent pl-0.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
                />
              </div>
              <FieldDescription id={`${id}-code-hint`}>
                {adding
                  ? "The word in their link. Empty: made from the name. Pasting their handle works too: @ayesha_k becomes ayesha-k."
                  : "Changing it stops links already shared with the old code from crediting them."}
              </FieldDescription>
            </Field>
            <Field className="max-w-xs">
              <FieldLabel htmlFor={`${id}-commission`}>Commission (optional)</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id={`${id}-commission`}
                  name="commission"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step={0.01}
                  defaultValue={influencer?.commissionPercent ?? undefined}
                  placeholder="10"
                  aria-describedby={`${id}-commission-hint`}
                  className="w-28"
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
              <FieldDescription id={`${id}-commission-hint`}>Their share of delivered sales, delivery charges left out. Empty for none.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-note`}>Note (optional)</FieldLabel>
              <Textarea id={`${id}-note`} name="note" maxLength={500} rows={3} defaultValue={influencer?.note} placeholder="@ayesha.styles on Instagram · 0300 1234567 · paid monthly" />
              <FieldDescription>Their handle, number or what you agreed. Only you see this.</FieldDescription>
            </Field>
            {influencer ? (
              <Field orientation="horizontal">
                <Checkbox id={`${id}-active`} name="active" defaultChecked={influencer.active} />
                <FieldLabel htmlFor={`${id}-active`} className="flex flex-col items-start gap-0.5 font-normal">
                  <span className="font-medium">Credit visits and orders to them</span>
                  <span className="text-sm text-muted-foreground">Untick to pause: their links still open the shop, but nothing new is credited to them.</span>
                </FieldLabel>
              </Field>
            ) : null}
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-wrap gap-x-3 gap-y-2">
          <Button type="submit" disabled={pending}>
            {pending ? (
              <>
                <Spinner aria-hidden="true" /> {adding ? "Adding…" : "Saving…"}
              </>
            ) : adding ? (
              "Add influencer"
            ) : (
              "Save"
            )}
          </Button>
          {adding ? <LinkButton variant="ghost" href="/admin/influencers">Cancel</LinkButton> : null}
          <FormStatus state={state} />
        </CardFooter>
      </Card>
    </form>
  );
}
