import { useEffect, useState } from "react";
import type { Answer } from "./types";

// What the server answers to something that is being typed: asked once the typing rests, and only the newest question
// counts. Until its answer comes the last one stays, unless it was for something else (`about`). `input` null: nothing to
// ask. `asked`: what the answer is for.
export function useAnswer<Input, T>(action: (input: Input) => Promise<Answer<T>>, input: Input | null, waitMs: number, about?: number) {
  const key = input === null ? null : JSON.stringify(input);
  const [tries, setTries] = useState(0);
  const [last, setLast] = useState<{ key: string; asked: Input; tries: number; about?: number; answer: Answer<T> } | null>(null);
  if (last && (key === null || last.about !== about)) setLast(null);

  useEffect(() => {
    if (key === null) return;
    let newest = true;
    const timer = setTimeout(async () => {
      const asked = JSON.parse(key) as Input;
      const answer = await action(asked).catch((): Answer<T> => ({ error: "No answer from the website. Check your connection and try again." }));
      if (newest) setLast({ key, asked, tries, about, answer });
    }, waitMs);
    return () => {
      newest = false;
      clearTimeout(timer);
    };
  }, [about, action, key, tries, waitMs]);

  return {
    answer: last?.answer ?? null,
    asked: last?.asked ?? null,
    pending: key !== null && (last?.key !== key || last.tries !== tries),
    tryAgain: () => setTries((count) => count + 1),
  };
}
