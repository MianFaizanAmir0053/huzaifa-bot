"use client";

import { useRef, useState } from "react";
import { FactForm } from "./fact-form";
import { FactList } from "./fact-list";
import { QuestionBox } from "./question-box";
import { EMPTY, namesPieces, sameLine, saysSomething, type Draft, type SavedLine } from "./types";

// The form, the saved lines and the test share the line that is being written.
export function FactsBoard({ saved, maxPicked }: { saved: SavedLine[]; maxPicked: number }) {
  const [draft, setDraft] = useState(EMPTY);
  const [round, setRound] = useState(0);
  const firstField = useRef<HTMLInputElement>(null);
  const unsaved = !sameLine(draft, saved.find(({ line }) => line.id === draft.id)?.line ?? EMPTY);

  const put = (next: Draft) => {
    setDraft(next);
    setRound((count) => count + 1);
  };

  return (
    <div className="flex flex-col gap-12">
      <FactForm draft={draft} round={round} unsaved={unsaved} maxPicked={maxPicked} firstField={firstField} onChange={setDraft} onDone={() => put(EMPTY)} />
      <FactList
        saved={saved}
        openId={draft.id}
        unsaved={unsaved}
        firstField={firstField}
        onOpen={(next) => {
          put(next);
          firstField.current?.focus();
        }}
        onRemoved={(id) => id === draft.id && put(EMPTY)}
      />
      <QuestionBox draft={unsaved && namesPieces(draft) && saysSomething(draft) ? draft : null} />
    </div>
  );
}
