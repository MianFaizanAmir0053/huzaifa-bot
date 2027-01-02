"use client";

import { useRef, useState, useTransition, type RefObject } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Section } from "@/components/admin/section";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { previewFact, saveFact } from "./actions";
import { PickByHand } from "./pick-by-hand";
import { PieceRow } from "./piece-row";
import { has, leaveOut, missingText, namesPieces, products, saysSomething, takeIn, type Draft, type NamedPiece, type Preview } from "./types";
import { useAnswer } from "./use-answer";

type Props = {
  draft: Draft;
  // Counts the lines opened in this form, so that the next one starts without the products of the last.
  round: number;
  unsaved: boolean;
  maxPicked: number;
  firstField: RefObject<HTMLInputElement | null>;
  onChange: (draft: Draft) => void;
  onDone: () => void;
};

// A new line, or a saved one that is being changed.
export function FactForm({ draft, round, unsaved, maxPicked, firstField, onChange, onDone }: Props) {
  // The words whose products are all shown: other words start with a short list again.
  const [allOf, setAllOf] = useState<string | null>(null);
  const all = allOf === draft.covers;
  const named = namesPieces(draft);
  const { answer, asked, pending, tryAgain } = useAnswer(previewFact, named || draft.fact.trim() ? { ...draft, all } : null, 400, round);
  const preview = answer?.data;
  const [result, setResult] = useState<ActionState>({});
  const [saving, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  const change = (next: Draft) => {
    if (next.also.length > maxPicked || next.except.length > maxPicked) {
      setResult({ error: `One line can have at most ${maxPicked} pieces picked by hand, and as many left out. Make a second line for the rest.` });
      return;
    }
    setResult({});
    onChange(next);
  };
  // Left out is known here at once; the rest of the list comes from the server.
  const left = preview?.pieces.filter(({ sku }) => has(draft.except, sku)).length ?? 0;
  const covered = named && preview ? preview.total - left : 0;
  // Nobody saves words whose products they haven't seen.
  const seen = preview !== undefined && asked?.covers === draft.covers;
  const ready = seen && covered > 0 && saysSomething(draft);
  const todo = !named ? "First write which products." : !seen ? (pending ? "Checking which products it covers." : null) : !covered ? "No product is covered yet." : !saysSomething(draft) ? "Now write what is true of them." : null;

  const save = () => {
    if (saving || !ready) return;
    setResult({});
    start(async () => {
      const saved = await saveFact(draft).catch((): ActionState => ({ error: "No answer from the website. Refresh the page to see whether it was saved." }));
      setResult(saved);
      if (saved.error) return;
      onDone();
      // The list above is gone, so the page is shorter now.
      requestAnimationFrame(() => end.current?.scrollIntoView({ block: "center" }));
    });
  };

  return (
    <Section title={draft.id ? "Edit a fact" : "Add a fact"} description="One line for a whole group. New stock of the group has it by itself.">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        className="flex max-w-3xl flex-col gap-6"
      >
        <Field>
          <FieldLabel htmlFor="fact-covers">Which products</FieldLabel>
          <Input
            ref={firstField}
            id="fact-covers"
            autoComplete="off"
            maxLength={200}
            value={draft.covers}
            readOnly={saving}
            onChange={(event) => change({ ...draft, covers: event.target.value })}
            // A phone's "Go" only means that the words are finished.
            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
            placeholder="sweatshirts, zara hoodies"
            aria-describedby="fact-covers-help"
            className="scroll-mt-20"
          />
          <FieldDescription id="fact-covers-help">Use words from the product names, or their kind. A comma starts another group. A product code works too.</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor="fact-text">What is true of them</FieldLabel>
          <Textarea
            id="fact-text"
            dir="auto"
            rows={2}
            maxLength={300}
            value={draft.fact}
            readOnly={saving}
            onChange={(event) => change({ ...draft, fact: event.target.value })}
            placeholder="Fleece, round neck, no collar"
            aria-describedby="fact-text-help"
          />
          <FieldDescription id="fact-text-help">Write only what is true of every one of them. Customers can read it.</FieldDescription>
          <p role="status" className="text-sm">
            {saysSomething(draft) && preview ? (
              preview.searchable.length ? <>The bot can search by: <strong className="font-semibold">{preview.searchable.join(", ")}</strong>.</> : "The bot will read this line to customers, but can't search by it."
            ) : null}
          </p>
        </Field>

        <section aria-label="Products this line covers" aria-busy={pending} className="flex flex-col gap-3 border-t pt-5">
          <p role="status" className="type-wide flex min-h-7 flex-wrap items-center gap-x-3 text-lg leading-tight font-bold">
            {!named ? <span className="text-sm font-normal tracking-normal text-muted-foreground">The products it covers show here before you save.</span> : preview ? <span>Covers {products(covered)}{left ? `, ${left} left out` : ""}</span> : pending ? "Checking…" : null}
            {named && preview && pending ? <Spinner role="presentation" aria-hidden="true" className="text-muted-foreground" /> : null}
          </p>
          {answer?.error && !pending ? (
            <div className="flex flex-col items-start gap-2">
              <FormStatus state={{ error: answer.error }} />
              <Button type="button" variant="secondary" onClick={tryAgain}>Try again</Button>
            </div>
          ) : null}
          {named && preview ? <Covered draft={draft} preview={preview} loading={all && pending} disabled={saving} onAll={() => setAllOf(draft.covers)} onChange={change} /> : null}
        </section>

        <PickByHand key={round} draft={draft} disabled={saving} onChange={change} />

        <div ref={end} className="flex flex-col gap-3 border-t pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={saving || !ready} aria-describedby={todo ? "fact-todo" : undefined}>{saving ? <><Spinner aria-hidden="true" /> Saving…</> : draft.id ? "Save changes" : "Save fact"}</Button>
            {draft.id || unsaved ? (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setResult({});
                  onDone();
                  firstField.current?.focus();
                }}
              >
                {draft.id ? "Cancel" : "Clear"}
              </Button>
            ) : null}
          </div>
          {todo && !result.message ? <p id="fact-todo" className="text-sm text-muted-foreground">{todo}</p> : null}
          <FormStatus state={result} />
        </div>
      </form>
    </Section>
  );
}

const ownWords = ({ takes }: NamedPiece): string =>
  takes ? `Its own name or another line says otherwise, and that is kept. From this line it takes: ${takes}.` : "Its own name or another line says otherwise, and that is kept.";

function Covered({ draft, preview, loading, disabled, onAll, onChange }: { draft: Draft; preview: Preview; loading: boolean; disabled: boolean; onAll: () => void; onChange: (draft: Draft) => void }) {
  const { pieces, total, otherwise, missing } = preview;
  return (
    <>
      {missing.map((one) => <p key={one.group} className="w-fit text-sm font-medium break-words text-signal light:px-1">{missingText(one)}</p>)}
      {!total && !missing.length ? <p className="w-fit text-sm font-medium text-signal light:px-1">These words name no product. Use a word from the names, or the kind, such as sweatshirts.</p> : null}
      {otherwise ? <p className="text-sm text-muted-foreground">{products(otherwise)} already {otherwise === 1 ? "says" : "say"} something else, and that is kept.</p> : null}
      {pieces.length ? (
        <ul aria-label="Products" className="border-t">
          {pieces.map((piece) => {
            const out = has(draft.except, piece.sku);
            const note = [piece.byHand ? "Added by hand." : null, !out && piece.takes !== undefined ? ownWords(piece) : null].filter(Boolean).join(" ");
            return <PieceRow key={piece.sku} piece={piece} state={out ? "out" : "in"} note={note} takeIn="Take back" disabled={disabled} onToggle={() => onChange(out ? takeIn(draft, piece.sku, !piece.byHand) : leaveOut(draft, piece.sku))} />;
          })}
        </ul>
      ) : null}
      {total > pieces.length ? <Button type="button" variant="secondary" className="w-fit" disabled={loading} onClick={onAll}>{loading ? "Loading…" : `Show all ${total.toLocaleString("en-PK")}`}</Button> : null}
    </>
  );
}
