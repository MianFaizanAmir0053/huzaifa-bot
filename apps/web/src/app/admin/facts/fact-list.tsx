"use client";

import { useRef, useState, useTransition, type RefObject } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Section } from "@/components/admin/section";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { removeFact } from "./actions";
import { ConfirmButton, type Question } from "./confirm-button";
import { EMPTY, products, type Draft, type SavedLine } from "./types";

const EXAMPLES: Draft[] = [
  { ...EMPTY, covers: "sweatshirts", fact: "Fleece, round neck, no collar" },
  { ...EMPTY, covers: "polo shirts", fact: "Cotton, collar, half sleeves" },
];

const LOSES: Question = { title: "Throw away the line you're writing?", text: "It isn't saved yet.", yes: "Throw it away" };

type Props = {
  saved: SavedLine[];
  // The line that is open in the form, and whether the form holds something that isn't saved.
  openId: string | null;
  unsaved: boolean;
  firstField: RefObject<HTMLInputElement | null>;
  onOpen: (draft: Draft) => void;
  onRemoved: (id: string) => void;
};

export function FactList({ saved, openId, unsaved, firstField, onOpen, onRemoved }: Props) {
  const [result, setResult] = useState<ActionState>({});
  const [removing, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const question = unsaved ? LOSES : undefined;

  const remove = (id: string) =>
    start(async () => {
      setResult({});
      const removed = await removeFact(id).catch((): ActionState => ({ error: "No answer from the website. Refresh the page to see whether it was removed." }));
      setResult(removed);
      if (!removed.error) onRemoved(id);
    });

  return (
    <Section title="Saved facts" description={saved.length ? "If two lines disagree, the one about fewer products counts." : undefined}>
      <div ref={list} tabIndex={-1} aria-label="Saved facts" role="group" className="flex max-w-3xl flex-col gap-4">
        <FormStatus state={result} />
        {saved.length ? (
          <ul className="border-t">
            {saved.map(({ line, count, missing }) => {
              const name = line.covers || "Picked by hand";
              const more = [line.also.length ? `${line.also.length} added by hand` : null, line.except.length ? `${line.except.length} left out` : null].filter(Boolean);
              return (
                <li key={line.id} className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-start sm:gap-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                      <span className="min-w-0 break-words">{name}</span>
                      {openId === line.id ? <Badge>Editing</Badge> : null}
                    </p>
                    <p dir="auto" className="break-words">{line.fact}</p>
                    {count ? (
                      <p className="text-sm break-words text-muted-foreground">
                        {[products(count), ...more].join(", ")}.{missing.length ? ` No product for ${missing.map((group) => `“${group}”`).join(", ")} now.` : ""}
                      </p>
                    ) : (
                      <p className="w-fit text-sm font-medium text-signal light:px-1">Covers no product now, so the bot doesn&apos;t use it. Change its words or remove it.</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <ConfirmButton variant="secondary" disabled={removing} question={question} next={firstField} aria-label={`Edit: ${name}`} onConfirm={() => onOpen({ ...line })}>Edit</ConfirmButton>
                    <ConfirmButton
                      variant="ghost"
                      disabled={removing}
                      question={{ title: "Remove this fact?", text: `“${line.fact}” for ${name === line.covers ? `“${name}”` : "the pieces picked by hand"}. The bot and the website stop using it.`, yes: "Remove", danger: true }}
                      next={list}
                      aria-label={`Remove: ${name}`}
                      onConfirm={() => remove(line.id)}
                    >
                      Remove
                    </ConfirmButton>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Nothing saved yet</EmptyTitle>
              <EmptyDescription>Two examples. Tap one to put it in the form above, then change it to fit your stock. Nothing is saved until you press Save.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-col items-stretch">
              {EXAMPLES.map((example) => (
                <ConfirmButton key={example.covers} variant="outline" question={question} next={firstField} onConfirm={() => onOpen(example)} className="h-auto min-h-11 justify-start py-2.5 text-left whitespace-normal">
                  <span>Example: {example.covers}. {example.fact}</span>
                </ConfirmButton>
              ))}
            </EmptyContent>
          </Empty>
        )}
      </div>
    </Section>
  );
}
