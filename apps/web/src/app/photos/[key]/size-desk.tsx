"use client";

import { CircleAlert, CircleCheck, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { callShop, whyNot } from "@/photos/call";
import { matching } from "@/photos/pick";
import { MAX_SIZE_LENGTH, PICKS_PER_PAGE, type SizeProduct } from "@/photos/types";
import { ProductLine } from "./photo-desk";

// The products with one piece left whose size nobody knows. A worker looks at the label and taps the size.
export function SizeDesk({ photoKey, open }: { photoKey: string; open: boolean }) {
  const [list, setList] = useState<SizeProduct[] | null>(null);
  // Saved or undone here since the list was read: the size that is noted now, by product.
  const [changes, setChanges] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [spoken, setSpoken] = useState("");
  // Goes up when a size is sent, and when it is answered.
  const sent = useRef(0);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    async function read() {
      const before = sent.current;
      try {
        const { products } = await callShop<{ products: SizeProduct[] }>(photoKey, "/api/photos/sizes", { signal: abort.signal });
        // Read while a size was being saved, it may not have that one. What is on the screen does.
        if (sent.current !== before) return;
        setList(products);
        setChanges(new Map());
        setError(null);
      } catch (failure) {
        if (!abort.signal.aborted) setError(whyNot(failure));
      }
    }
    void read();
    // The phone was in a pocket, and pieces were sold meanwhile.
    const back = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      abort.abort();
      document.removeEventListener("visibilitychange", back);
    };
  }, [open, photoKey, attempt]);

  async function send(method: "POST" | "DELETE", product: SizeProduct, size: string) {
    sent.current += 1;
    try {
      const { size: noted } = await callShop<{ size: string | null }>(photoKey, `/api/photos/sizes?${new URLSearchParams({ product: product.id, size })}`, { method });
      setChanges((current) => new Map(current).set(product.id, noted));
      setSpoken(noted ? `Size ${noted} noted` : "Undone, the size is missing again");
    } finally {
      sent.current += 1;
    }
  }

  const notedOf = ({ id, noted }: SizeProduct) => {
    const change = changes.get(id);
    return change === undefined ? noted : change;
  };
  const left = list?.filter((product) => notedOf(product) === null).length;
  const q = text.trim();
  const found = matching(list ?? [], q);
  const card = (product: SizeProduct) => (
    <SizeCard product={product} noted={notedOf(product)} onNote={(size) => send("POST", product, size)} onUndo={(size) => send("DELETE", product, size)} />
  );
  // A card stays where it is when its size is saved: they see that it was, and can undo it there.
  const missing = found.filter((product) => product.noted === null);
  const noted = found.filter((product) => product.noted !== null);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-6 pb-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl">One piece left, size missing</h1>
        {left !== undefined ? (
          <p className="text-muted-foreground">{left ? `${left} product${left === 1 ? "" : "s"}` : "Every last piece has its size."}</p>
        ) : error ? null : (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Spinner aria-hidden /> Loading…
          </p>
        )}
      </header>

      {error ? (
        <div className="flex items-center gap-3 bg-card p-4">
          <Problem text={error} className="flex-1" />
          <Button type="button" variant="secondary" className="h-11 px-4" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </Button>
        </div>
      ) : null}

      {list ? (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-muted-foreground">Name or code</span>
            <span className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" value={text} onChange={(event) => setText(event.target.value)} maxLength={100} autoComplete="off" enterKeyHint="search" className="h-12 pl-10 text-base md:text-base" />
            </span>
          </label>
          <p aria-live="polite" className="text-sm text-muted-foreground empty:hidden">
            {!q ? "" : found.length ? `${found.length} found` : `Nothing found for “${q}”. Only products with one piece left are listed here.`}
          </p>
          <Cards products={missing} card={card} />
          {noted.length ? (
            <section aria-labelledby="noted-title" className="flex flex-col gap-3 pt-4">
              <h2 id="noted-title" className="text-lg font-bold">Already noted</h2>
              <Cards products={noted} card={card} />
            </section>
          ) : null}
        </>
      ) : null}
      <p aria-live="polite" className="sr-only">{spoken}</p>
    </main>
  );
}

// Some at a time, for the phone's sake.
function Cards({ products, card }: { products: readonly SizeProduct[]; card: (product: SizeProduct) => React.ReactNode }) {
  const [limit, setLimit] = useState(PICKS_PER_PAGE);
  if (!products.length) return null;
  return (
    <>
      <ul className="flex flex-col gap-3">
        {products.slice(0, limit).map((product) => (
          <li key={product.id}>{card(product)}</li>
        ))}
      </ul>
      {products.length > limit ? (
        <Button type="button" variant="secondary" className="h-12 text-base" onClick={() => setLimit((value) => value + PICKS_PER_PAGE)}>
          Show more
        </Button>
      ) : null}
    </>
  );
}

// The size isn't on a button: they type it. No size has an empty name.
const OTHER = "";

function SizeCard({ product, noted, onNote, onUndo }: { product: SizeProduct; noted: string | null; onNote: (size: string) => Promise<void>; onUndo: (size: string) => Promise<void> }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The button they pressed goes away. What comes in its place takes the focus.
  const [pressed, setPressed] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  async function run(work: Promise<void>) {
    setPressed(true);
    setBusy(true);
    setError(null);
    try {
      await work;
      setPicked(null);
      setTyped("");
    } catch (failure) {
      setError(whyNot(failure));
    }
    setBusy(false);
  }

  function pick(size: string) {
    setPicked(size);
    setError(null);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    const size = picked || typed.trim();
    if (size) return void run(onNote(size));
    setError("Type the size on the label first");
    field.current?.focus();
  }

  return (
    <article aria-label={product.name} className="flex flex-col gap-3 bg-card p-4">
      <div className="flex items-center gap-3">
        <ProductLine product={product} />
      </div>
      {noted !== null ? (
        <div className="flex items-center gap-3">
          <CircleCheck className="size-5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 font-medium break-words">Size {noted} noted</p>
          <Button type="button" variant="secondary" className="h-11 px-4" disabled={busy} autoFocus={pressed} onClick={() => void run(onUndo(noted))}>
            {busy ? "Undoing…" : "Undo"}
          </Button>
        </div>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-3">
          <div role="group" aria-label={`Size of ${product.name}`} className="grid grid-cols-4 gap-2">
            {[...product.sizes, OTHER].map((size, index) => (
              <button
                key={size}
                type="button"
                aria-pressed={picked === size}
                disabled={busy}
                autoFocus={pressed && index === 0}
                onClick={() => pick(size)}
                className="min-h-12 cursor-pointer border border-input px-1 py-1.5 leading-tight font-semibold hover:border-foreground disabled:cursor-default aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground light:aria-pressed:border-foreground"
              >
                {size === OTHER ? "Other" : size}
              </button>
            ))}
          </div>
          {picked === OTHER ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-muted-foreground">Size on the label</span>
              <Input
                ref={field}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setError(null);
                }}
                disabled={busy}
                maxLength={MAX_SIZE_LENGTH}
                autoComplete="off"
                autoFocus
                enterKeyHint="done"
                className="h-12 text-base md:text-base"
              />
            </label>
          ) : null}
          {picked !== null ? (
            <Button type="submit" className="h-12 w-full text-base font-bold whitespace-normal" disabled={busy}>
              {busy ? <Spinner aria-hidden data-icon="inline-start" /> : null}
              {busy ? "Saving…" : picked === OTHER ? "Save this size" : `Save size ${picked}`}
            </Button>
          ) : null}
        </form>
      )}
      {error ? <Problem text={error} /> : null}
    </article>
  );
}

function Problem({ text, className }: { text: string; className?: string }) {
  return (
    <p role="alert" className={cn("flex items-start gap-2 text-sm text-destructive", className)}>
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </p>
  );
}
