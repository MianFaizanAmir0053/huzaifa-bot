"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { NativeCheckbox } from "@/components/admin/native-checkbox";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { AnswerTo, QuestionView } from "./types";

const MAX_FACT = 300;
const MAX_SHOP_TEXT = 1_000;

export const TEXT_LINK = "inline-flex min-h-10 items-center font-medium text-foreground underline underline-offset-4 hover:text-signal pointer-coarse:min-h-11";

// The answer is typed in an input or in a textarea, depending on the question.
export type AnswerField = HTMLInputElement & HTMLTextAreaElement;

// An answer while it is being written. `unticked`: the listed pieces it isn't true for.
export type Draft = { to: AnswerTo["to"]; unticked: string[]; answer: string };

// A product fact is one line.
export const asFieldText = (place: QuestionView["place"], text: string): string => (place === "facts" ? text.replace(/\s+/g, " ") : text).trim();

export const firstDraft = ({ place, suggestion }: QuestionView): Draft => ({ to: place === "facts" ? "pieces" : "shop", unticked: [], answer: asFieldText(place, suggestion ?? "") });

const count = (number: number) => number.toLocaleString("en-PK");

type Props = {
  question: QuestionView;
  draft: Draft;
  saving: boolean;
  field: RefObject<AnswerField | null>;
  onChange: (draft: Draft) => void;
  onSave: (to: AnswerTo, answer: string) => void;
  onClose: () => void;
};

export function AnswerForm({ question, draft, saving, field, onChange, onSave, onClose }: Props) {
  const { place, pieces, kind, suggestion } = question;
  const id = useId();
  useEffect(() => field.current?.focus(), [field]);

  const ticked = pieces.filter(({ sku }) => !draft.unticked.includes(sku));
  const to: AnswerTo = draft.to === "shop" ? { to: "shop" } : draft.to === "kind" && kind ? { to: "kind", covers: kind.covers } : { to: "pieces", skus: ticked.map(({ sku }) => sku) };
  const canChoose = place === "facts" || place === "otherFaq";
  // With only one thing to choose, the pieces or the shop, there is nothing to ask.
  const asksWhich = canChoose && (kind !== null || (place === "otherFaq" && pieces.length > 0));

  const max = to.to === "shop" ? MAX_SHOP_TEXT : MAX_FACT;
  const answer = (to.to === "shop" ? draft.answer : draft.answer.replace(/\s+/g, " ")).trim();
  const todo =
    to.to === "pieces" && !ticked.length ? (pieces.length ? "Tick at least one piece." : "Choose what it is true for.")
    : !answer ? "Write the answer first."
    : answer.length > max ? `Make it shorter: it has ${count(answer.length)} characters, and ${count(max)} fit.`
    : null;

  const choose = (next: Draft["to"]) => onChange({ ...draft, to: next });
  const pieceBoxes = (
    <ul className="border-t">
      {pieces.map(({ sku, name, href }) => (
        <li key={sku} className="flex items-center gap-3 border-b">
          <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
            <NativeCheckbox
              checked={!draft.unticked.includes(sku)}
              onChange={(event) => onChange({ ...draft, unticked: event.target.checked ? draft.unticked.filter((one) => one !== sku) : [...draft.unticked, sku] })}
            />
            <PieceName name={name} sku={sku} />
          </label>
          <Link href={href} prefetch={false} target="_blank" aria-label={`View ${name}, ${sku}, in a new tab`} className={cn(TEXT_LINK, "shrink-0 px-1 text-sm")}>View</Link>
        </li>
      ))}
    </ul>
  );

  const box = {
    id: `${id}-answer`,
    ref: field,
    dir: "auto",
    maxLength: max,
    value: draft.answer,
    readOnly: saving,
    placeholder: question.example || undefined,
    "aria-describedby": `${id}-help`,
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving && !todo) onSave(to, answer);
      }}
      className="flex flex-col gap-5 border-t pt-4"
    >
      {asksWhich || (canChoose && pieces.length) ? (
        <FieldSet disabled={saving} className="min-w-0 gap-0">
          <FieldLegend variant="label">{asksWhich ? "What is it true for?" : "Which pieces is it true for?"}</FieldLegend>
          {asksWhich ? (
            <>
              {place === "otherFaq" ? <Choice name={`${id}-to`} checked={to.to === "shop"} onChoose={() => choose("shop")} label="The whole shop" /> : null}
              {pieces.length ? <Choice name={`${id}-to`} checked={to.to === "pieces"} onChoose={() => choose("pieces")} label={pieces.length === 1 ? "This piece" : "These pieces"} /> : null}
              {to.to === "pieces" && pieces.length ? <div className="ps-8 pb-2">{pieceBoxes}</div> : null}
              {kind ? <Choice name={`${id}-to`} checked={to.to === "kind"} onChoose={() => choose("kind")} label={`All ${kind.covers} (${count(kind.count)})`} warning="The bot will say this of every one of them." /> : null}
            </>
          ) : pieceBoxes}
        </FieldSet>
      ) : null}

      <Field>
        <FieldLabel htmlFor={`${id}-answer`}>Your answer</FieldLabel>
        {place === "facts" ? (
          <Input
            {...box}
            autoComplete="off"
            onChange={(event) => onChange({ ...draft, answer: event.target.value })}
            // A phone's "Go" only means that the words are finished.
            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
            className="scroll-mt-20"
          />
        ) : (
          <Textarea {...box} rows={3} onChange={(event) => onChange({ ...draft, answer: event.target.value })} className="scroll-mt-20" />
        )}
        <FieldDescription id={`${id}-help`}>
          {suggestion && draft.answer === asFieldText(place, suggestion) ? "This is what you told a customer. Check it before you save. " : ""}
          {to.to === "shop" ? "Write a full sentence. It goes into Shop info: the bot repeats it to customers, and the website shows it." : "Customers can read this. Write only what is true."}
        </FieldDescription>
      </Field>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={saving || todo !== null} aria-describedby={todo ? `${id}-todo` : undefined}>{saving ? <><Spinner aria-hidden="true" /> Saving…</> : to.to === "pieces" && ticked.length ? `Save for ${ticked.length} ${ticked.length === 1 ? "piece" : "pieces"}` : "Save"}</Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Close</Button>
        </div>
        {todo ? <p id={`${id}-todo`} className="text-sm text-muted-foreground">{todo}</p> : null}
      </div>
    </form>
  );
}

// Nothing to write here: a photo is the answer.
export function PiecesWithoutPhoto({ pieces, onClose }: { pieces: QuestionView["pieces"]; onClose: () => void }) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => text.current?.focus(), []);
  return (
    <div className="flex flex-col items-start gap-3 border-t pt-4">
      <p ref={text} tabIndex={-1}>{pieces.length === 1 ? "This piece has no photo yet. Open it to add one." : "These pieces have no photo yet. Open one to add it."}</p>
      <ul className="w-full border-t">
        {pieces.map(({ sku, name, href }) => (
          <li key={sku} className="border-b">
            <Link href={href} prefetch={false} className="flex min-h-11 items-center py-2 underline-offset-4 hover:underline"><PieceName name={name} sku={sku} /></Link>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" onClick={onClose}>Close</Button>
    </div>
  );
}

const PieceName = ({ name, sku }: { name: string; sku: string }) => (
  <span className="min-w-0 break-words">{name} <span className="text-xs text-muted-foreground">{sku}</span></span>
);

function Choice({ name, checked, label, warning, onChoose }: { name: string; checked: boolean; label: ReactNode; warning?: string; onChoose: () => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2.5">
      <span className="relative mt-px inline-flex size-5 shrink-0">
        <input
          type="radio"
          name={name}
          checked={checked}
          onChange={onChoose}
          className="peer size-5 cursor-pointer appearance-none rounded-full border border-input transition-colors checked:border-primary checked:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
        />
        <span className="pointer-events-none absolute inset-0 m-auto hidden size-2 rounded-full bg-primary-foreground peer-checked:block" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="break-words">{label}</span>
        {warning ? <span className={cn("w-fit text-sm", checked ? "font-medium text-signal light:px-1" : "text-muted-foreground")}>{warning}</span> : null}
      </span>
    </label>
  );
}
