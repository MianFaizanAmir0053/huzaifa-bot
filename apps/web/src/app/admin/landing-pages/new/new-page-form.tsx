"use client";

import { startTransition, useActionState, useId } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { LinkButton } from "@/components/admin/link-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

export function NewPageForm({ action }: { action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});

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
              <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
              <Input id={`${id}-title`} name="title" required maxLength={80} placeholder="Eid Collection 2027" autoFocus />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-slug`}>Address (optional)</FieldLabel>
              <div className="flex items-center rounded-lg border bg-muted/40 pl-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <span className="shrink-0 text-sm text-muted-foreground">/collections/</span>
                <Input
                  id={`${id}-slug`}
                  name="slug"
                  maxLength={60}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  title="Lowercase letters, digits and single dashes"
                  placeholder="eid-collection-2027"
                  className="border-0 bg-transparent pl-0.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
                />
              </div>
              <FieldDescription>Empty: made from the title. You can change it later.</FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-wrap gap-x-3 gap-y-2">
          <Button type="submit" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Creating…</> : "Create page"}</Button>
          <LinkButton variant="ghost" href="/admin/landing-pages">Cancel</LinkButton>
          <FormStatus state={state} />
        </CardFooter>
      </Card>
    </form>
  );
}
