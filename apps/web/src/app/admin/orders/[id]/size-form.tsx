"use client";

import { useActionState, useId, useState } from "react";
import { keepInput } from "@/components/admin/keep-input";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "../../conversations/action-button";
import type { StepState } from "../actions";
import { StepResult, TellThem } from "./order-steps";

type SizeFormProps = {
  action: (state: StepState, formData: FormData) => Promise<StepState>;
  // Which of the order's pieces it is, counted from 0.
  piece: number;
  size: string;
  // `check`: nobody has recorded that size, so somebody has to look for it on the shelf.
  sizes: readonly { size: string; check: boolean }[];
  // What the customer reads, with "…" for the size. Null when the order has no chat.
  preview: string | null;
  // As in order-steps.tsx.
  seen: string;
};

export function SizeForm({ action, piece, size, sizes, preview, seen }: SizeFormProps) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} onSubmit={keepInput(formAction)} className="flex w-full flex-col items-start gap-4">
      <input type="hidden" name="piece" value={piece} />
      <input type="hidden" name="seen" value={seen} />
      {/* Once it is changed, there is another one to pick. */}
      <OtherSizes key={size} sizes={sizes} preview={preview} />
      <SubmitButton label="Save the new size" pendingLabel="Saving…" pending={pending} variant="secondary" />
      <StepResult state={state} />
    </form>
  );
}

function OtherSizes({ sizes, preview }: Pick<SizeFormProps, "sizes" | "preview">) {
  const id = useId();
  const [picked, setPicked] = useState("");
  return (
    <>
      <Field className="max-w-60">
        <FieldLabel htmlFor={id}>New size</FieldLabel>
        <NativeSelect id={id} name="size" required value={picked} onChange={(event) => setPicked(event.target.value)} className="w-full">
          <NativeSelectOption value="" disabled>Choose a size</NativeSelectOption>
          {sizes.map(({ size, check }) => (
            <NativeSelectOption key={size} value={size}>{check ? `${size} (check the shelf)` : size}</NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <TellThem text={preview && (picked ? preview.replace("…", () => picked) : "")} tell />
    </>
  );
}
