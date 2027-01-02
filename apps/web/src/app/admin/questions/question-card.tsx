"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { FormStatus } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "../facts/confirm-button";
import { bringBack, putAway, saveAnswer } from "./actions";
import { AnswerForm, asFieldText, firstDraft, PiecesWithoutPhoto, TEXT_LINK, type AnswerField, type Draft } from "./answer-form";
import type { AnswerTo, Asked, QuestionView, Result } from "./types";

const ASKS_SHOWN = 2;
const NO_ANSWER: Result = { error: "No answer from the website. Check your connection and try again." };
const NOT_SAVED: Result = { error: "No answer from the website, so it may not be saved. Your text is still here. Check your connection and try again." };

// The button that was pressed is gone, and the keyboard was not taken somewhere else since.
const focusIsLost = () => !document.activeElement || document.activeElement === document.body;

type Props = {
  question: QuestionView;
  open: boolean;
  // Something is about to happen to this question: it stays in the list even when the server drops it.
  onTouch: () => void;
  onOpen: () => void;
  onClose: () => void;
};

// What was written stays in the card: also when it is closed, put away, or couldn't be saved.
export function QuestionCard({ question, open, onTouch, onOpen, onClose }: Props) {
  const { key, title, about, wants, place } = question;
  const id = useId();
  const [draft, setDraft] = useState(() => firstDraft(question));
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<{ message: string; undo: boolean } | null>(null);
  const [allAsks, setAllAsks] = useState(false);
  const [busy, start] = useTransition();
  const field = useRef<AnswerField>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const comesBack = useRef(false);

  useEffect(() => {
    if (!comesBack.current || open || done || busy) return;
    comesBack.current = false;
    if (focusIsLost()) openButton.current?.focus();
  }, [open, done, busy]);

  const run = (action: () => Promise<Result>, lost: Result, then: (message: string) => void) => {
    setError(undefined);
    start(async () => {
      const result = await action().catch(() => lost);
      if (result.error !== undefined) setError(result.error);
      else then(result.message);
    });
  };

  const save = (to: AnswerTo, answer: string) =>
    run(() => saveAnswer({ key, place, words: title }, to, answer), NOT_SAVED, (message) => {
      const some = to.to === "pieces" && to.skus.length < question.pieces.length;
      setDone({ message: some ? `${message} The pieces you left out stay in the list.` : message, undo: false });
      onClose();
    });

  const notNeeded = () => {
    onTouch();
    run(() => putAway(key), NO_ANSWER, () => setDone({ message: "Put away.", undo: true }));
  };

  const undo = () =>
    run(() => bringBack(key), NO_ANSWER, () => {
      comesBack.current = true;
      setDone(null);
    });

  if (done) {
    return (
      <DoneLine error={error}>
        {done.undo ? (
          <>
            <p role="status" className="text-sm text-muted-foreground">{done.message}</p>
            <Button type="button" variant="link" className="px-2" disabled={busy} aria-label={`Undo: ${title}`} onClick={undo}>Undo</Button>
          </>
        ) : (
          <FormStatus state={{ message: done.message }} />
        )}
      </DoneLine>
    );
  }

  const change = (next: Draft) => {
    setError(undefined);
    setDraft(next);
  };
  const fromChat = [question.suggestion, ...question.asks.map(({ answer }) => answer)].some((answer) => answer !== null && asFieldText(place, answer) === draft.answer);
  const typed = draft.answer.trim() !== "" && !fromChat;
  const takeAnswer = (answer: string) => {
    change({ ...draft, answer: asFieldText(place, answer) });
    if (open) field.current?.focus();
    else onOpen();
  };
  const close = () => {
    comesBack.current = true;
    onClose();
  };
  const more = question.asks.length - ASKS_SHOWN;

  return (
    <li className="bg-card p-4 sm:p-5">
      <article aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-title`} className="type-wide text-lg leading-tight font-bold break-words">{title}</h2>
          {about ? <p className="text-sm font-medium break-words">{about}</p> : null}
          <p className="text-sm text-muted-foreground">
            {question.customers.toLocaleString("en-PK")} {question.customers === 1 ? "customer" : "customers"}, {question.asked > 1 ? "last " : ""}{question.last}
          </p>
          {wants.length ? <p className="text-sm break-words">They asked for: {wants.join(", ")}</p> : null}
        </div>

        {question.asks.length ? (
          <div className="flex flex-col items-start gap-1">
            <ul id={`${id}-asks`} aria-label="What customers wrote" className="w-full">
              {(allAsks ? question.asks : question.asks.slice(0, ASKS_SHOWN)).map((ask, index) => (
                <AskRow key={`${ask.href} ${ask.date} ${index}`} ask={ask}>
                  {ask.answer && place !== "photo" ? (
                    <ConfirmButton
                      variant="outline"
                      disabled={busy}
                      question={typed ? { title: "Replace what you wrote?", text: "The answer from the chat takes its place.", yes: "Replace" } : undefined}
                      next={field}
                      onConfirm={() => takeAnswer(ask.answer!)}
                    >
                      Use this answer
                    </ConfirmButton>
                  ) : null}
                </AskRow>
              ))}
            </ul>
            {more > 0 ? <Button type="button" variant="link" className="px-0" aria-expanded={allAsks} aria-controls={`${id}-asks`} onClick={() => setAllAsks(!allAsks)}>{allAsks ? "Show fewer" : `Show ${more} more`}</Button> : null}
          </div>
        ) : null}

        {!open ? (
          <div className="flex flex-col gap-2 border-t pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button ref={openButton} type="button" variant="secondary" disabled={busy} aria-label={`${place === "photo" ? "Show pieces" : "Answer"}: ${title}`} onClick={onOpen}>{place === "photo" ? "Show pieces" : "Answer"}</Button>
              <Button type="button" variant="ghost" disabled={busy} aria-label={`Not needed: ${title}`} onClick={notNeeded}>Not needed</Button>
            </div>
            {typed && !busy ? <p className="text-sm text-muted-foreground">You started an answer. It isn&apos;t saved yet.</p> : null}
          </div>
        ) : place === "photo" ? (
          <PiecesWithoutPhoto pieces={question.pieces} onClose={close} />
        ) : (
          <AnswerForm question={question} draft={draft} saving={busy} field={field} onChange={change} onSave={save} onClose={close} />
        )}
        <FormStatus state={{ error }} />
      </article>
    </li>
  );
}

function AskRow({ ask, children }: { ask: Asked; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 border-t pt-3 pb-1">
      {ask.words ? <p dir="auto" className="line-clamp-6 break-words">“{ask.words}”</p> : <p className="text-sm text-muted-foreground">Their message has no text, or is no longer stored.</p>}
      <p className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
        <span title={ask.date}>{ask.when}</span>
        {/* In a new tab: an answer that is being written stays here. */}
        <Link href={ask.href} prefetch={false} target="_blank" aria-label={`Open chat, ${ask.when}, in a new tab`} className={TEXT_LINK}>Open chat</Link>
      </p>
      {ask.answer ? (
        <div className="mb-2 flex flex-col items-start gap-2 border-s-2 border-foreground ps-3">
          <p className="max-w-full break-words">You answered: <bdi>{ask.answer}</bdi></p>
          {children}
        </div>
      ) : null}
    </li>
  );
}

// What is left of a card that was answered or put away.
function DoneLine({ error, children }: { error?: string; children: ReactNode }) {
  const line = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focusIsLost()) line.current?.focus();
  }, []);
  return (
    <li ref={line} tabIndex={-1} className="flex flex-col gap-1 bg-card px-4 py-1 sm:px-5">
      <div className="flex min-h-11 flex-wrap items-center gap-x-1">{children}</div>
      <FormStatus state={{ error }} className="pb-2" />
    </li>
  );
}
