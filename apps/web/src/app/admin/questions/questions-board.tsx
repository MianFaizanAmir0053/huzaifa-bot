"use client";

import { useState } from "react";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { QuestionCard } from "./question-card";
import type { QuestionView } from "./types";

// An answered question is gone from the next list of the server. The ones in `keep` stay where they were all the same:
// with "Saved", with "Undo", or with a half-written answer.
function keepInPlace(shown: QuestionView[], next: QuestionView[], keep: readonly string[]): QuestionView[] {
  const list = [...next];
  const placeOf = (key: string) => list.findIndex((one) => one.key === key);
  shown.forEach(({ key }, index) => {
    if (!keep.includes(key) || placeOf(key) >= 0) return;
    const above = shown.slice(0, index).findLast((one) => placeOf(one.key) >= 0);
    list.splice(above ? placeOf(above.key) + 1 : 0, 0, shown[index]!);
  });
  return list;
}

export function QuestionsBoard({ questions }: { questions: QuestionView[] }) {
  const [given, setGiven] = useState(questions);
  const [shown, setShown] = useState(questions);
  const [touched, setTouched] = useState<readonly string[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);

  if (given !== questions) {
    setGiven(questions);
    setShown(keepInPlace(shown, questions, touched));
  }

  const touch = (key: string) => setTouched((keys) => (keys.includes(key) ? keys : [...keys, key]));

  if (!shown.length) {
    return (
      <Empty>
        <EmptyDescription>Nothing is open now, and questions the bot can&apos;t answer will be listed here by themselves.</EmptyDescription>
      </Empty>
    );
  }
  return (
    <ul aria-label="Open questions, most asked first" className="flex max-w-3xl flex-col gap-3">
      {shown.map((question) => (
        <QuestionCard
          key={question.key}
          question={question}
          open={openKey === question.key}
          onTouch={() => touch(question.key)}
          onOpen={() => {
            touch(question.key);
            setOpenKey(question.key);
          }}
          onClose={() => setOpenKey((key) => (key === question.key ? null : key))}
        />
      ))}
    </ul>
  );
}
