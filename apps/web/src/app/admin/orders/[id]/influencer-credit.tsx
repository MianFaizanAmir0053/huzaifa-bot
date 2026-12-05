"use client";

import { startTransition, useActionState, useState } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import type { InfluencerChoice } from "@/influencers/admin-queries";

// Who sent the customer. The store fills it in for website orders; the owner can set or change it, for example
// when a WhatsApp customer says which influencer they came from.
export function InfluencerCredit({ current, choices, action, labelId }: { current: string | null; choices: InfluencerChoice[]; action: (state: ActionState, formData: FormData) => Promise<ActionState>; labelId: string }) {
  const [value, setValue] = useState(current ?? "");
  const [state, formAction, pending] = useActionState(action, {});
  const changed = value !== (current ?? "");

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="flex flex-col items-start gap-1.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect name="influencerId" size="sm" aria-labelledby={labelId} value={value} onChange={(event) => setValue(event.target.value)}>
          <NativeSelectOption value="">Nobody</NativeSelectOption>
          {choices.map((choice) => (
            <NativeSelectOption key={choice.id} value={choice.id}>
              {choice.name}
              {choice.active ? "" : " (paused)"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {changed ? (
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? <Spinner aria-hidden="true" /> : null}
            Save
          </Button>
        ) : null}
      </div>
      <FormStatus state={state} />
    </form>
  );
}
