"use client";

import { Check, CircleQuestionMark, SendHorizontal, X, type LucideIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { FormStatus } from "@/components/admin/form-status";
import { NativeCheckbox } from "@/components/admin/native-checkbox";
import { Section } from "@/components/admin/section";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { askQuestion } from "./actions";
import type { Answer, Draft, Trial } from "./types";

// `draft`: the line in the form above, when it says something that isn't saved yet.
export function QuestionBox({ draft }: { draft: Draft | null }) {
  const [question, setQuestion] = useState("");
  const [withLine, setWithLine] = useState(true);
  const [answer, setAnswer] = useState<Answer<Trial> | null>(null);
  const [asking, start] = useTransition();

  const ask = () => {
    if (asking || !question.trim()) return;
    start(async () => {
      setAnswer(await askQuestion({ question, draft: withLine ? draft : null }).catch((): Answer<Trial> => ({ error: "No answer from the website. Check your connection and try again." })));
    });
  };

  return (
    <Section title="Test a question" description="Write what a customer could ask and see what the bot finds. No AI is used, and nothing is sent to a customer.">
      <div className="flex max-w-3xl flex-col gap-6">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ask();
          }}
          className="flex flex-col gap-3"
        >
          <Field>
            <FieldLabel htmlFor="fact-question">A customer&apos;s question</FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id="fact-question" dir="auto" autoComplete="off" maxLength={500} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Fleece shirt collar wali, brown ya black, Nike logo" className="sm:flex-1" />
              <Button type="submit" variant="secondary" disabled={asking || !question.trim()}>{asking ? <Spinner aria-hidden="true" /> : <SendHorizontal aria-hidden="true" />} {asking ? "Testing…" : "Test"}</Button>
            </div>
          </Field>
          {draft ? (
            <Field orientation="horizontal" className="min-h-11">
              <NativeCheckbox id="fact-question-draft" checked={withLine} onChange={(event) => setWithLine(event.target.checked)} />
              <FieldLabel htmlFor="fact-question-draft" className="font-normal">Include the line I&apos;m writing</FieldLabel>
            </Field>
          ) : null}
        </form>
        <div aria-live="polite" aria-busy={asking} className="flex flex-col gap-5">
          {answer?.error ? <FormStatus state={{ error: answer.error }} /> : null}
          {answer?.data ? <Result {...answer.data} /> : null}
        </div>
      </div>
    </Section>
  );
}

const Title = ({ children }: { children: React.ReactNode }) => <h3 className="text-sm font-semibold">{children}</h3>;

function Result({ question, read, line, pieces, closest, unmatched }: Trial) {
  return (
    <>
      <p dir="auto" className="border-t pt-5 text-sm break-words text-muted-foreground">“{question}”</p>
      <div className="flex flex-col gap-1.5">
        <Title>What the bot reads</Title>
        {read.length ? (
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {read.map(({ label, value }) => <div key={label} className="flex min-w-0 gap-1.5"><dt className="text-muted-foreground">{label}:</dt><dd className="min-w-0 break-words">{value}</dd></div>)}
          </dl>
        ) : (
          <p>No kind, colour, size or price.</p>
        )}
        {unmatched.length ? <p className="break-words">No product has: {unmatched.join(", ")}</p> : null}
      </div>
      {line ? (
        <div className="flex flex-col gap-1.5">
          <Title>What the bot says first</Title>
          <blockquote dir="auto" className="border-s-4 border-foreground ps-4 break-words">{line}</blockquote>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Title>{!pieces.length ? "No product to show" : closest ? "Nothing fits exactly. The closest:" : "What the bot finds"}</Title>
        {pieces.length ? (
          <ul className="border-t">
            {pieces.map((piece) => (
              <li key={piece.sku} className="flex flex-col gap-1.5 border-b py-3">
                <p className="font-medium break-words">{piece.name} <span className="text-xs font-normal text-muted-foreground">{piece.sku} · {piece.category}</span></p>
                <Wishes icon={Check} label="Has" words={piece.has} className="font-medium" />
                <Wishes icon={X} label="Doesn't have" words={piece.hasNot} />
                <Wishes icon={CircleQuestionMark} label="Not written down" words={piece.unknown} className="text-muted-foreground" />
                <p dir="auto" className="text-sm break-words text-muted-foreground">{piece.facts.length ? `Your facts: ${piece.facts.join(". ")}` : "No fact covers it."}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}

function Wishes({ icon: Icon, label, words, className }: { icon: LucideIcon; label: string; words: string[]; className?: string }) {
  if (!words.length) return null;
  return (
    <p className={cn("flex items-start gap-2 text-sm", className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{label}: {words.join(", ")}</span>
    </p>
  );
}
