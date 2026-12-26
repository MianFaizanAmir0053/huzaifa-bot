"use client";

import { Camera, Check, CircleAlert, CircleCheck, ImagePlus, Search, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { isExactly } from "@/photos/pick";
import { MAX_PHOTOS_AT_ONCE, MAX_PICKS, PHOTO_KEY_HEADER, PICKS_PER_PAGE, type PhotoPicks, type PhotoProduct, type SavedPhoto } from "@/photos/types";
import { formatRs, titleCase } from "@/storefront/types";
import { shrinkPhoto } from "@/photos/shrink";

const WAIT_MS = 200;

type Picture = { id: number; blob: Blob; url: string };
type Done = { product: PhotoProduct; imageIds: string[]; text: string };

const photoCount = (count: number) => `${count} photo${count === 1 ? "" : "s"}`;

export function PhotoDesk({ photoKey, first }: { photoKey: string; first: PhotoPicks }) {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [chosen, setChosen] = useState<PhotoProduct | null>(null);
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(PICKS_PER_PAGE);
  // Goes up after a save or undo, to read the list again.
  const [round, setRound] = useState(0);
  const [list, setList] = useState<{ q: string; picks: PhotoPicks }>({ q: "", picks: first });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const nextId = useRef(1);
  const topRef = useRef<HTMLDivElement>(null);
  const q = text.trim();

  async function call<T>(method: string, params: string, init: { body?: Blob; signal?: AbortSignal } = {}): Promise<T> {
    const response = await fetch(`/api/photos?${params}`, { method, headers: { [PHOTO_KEY_HEADER]: photoKey }, ...init });
    const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok || !body) throw new Error(body?.error ?? "Something went wrong. Try again.");
    return body;
  }

  useEffect(() => {
    // The page came with the first list.
    if (!q && limit === PICKS_PER_PAGE && round === 0) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/photos?${new URLSearchParams({ q, limit: String(limit) })}`, { headers: { [PHOTO_KEY_HEADER]: photoKey }, signal: abort.signal });
        const body = await response.json();
        if (response.ok) setList({ q, picks: body });
        else setError(body.error);
      } catch {
        if (!abort.signal.aborted) setError("No connection. Check the internet and try again.");
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, limit, round, photoKey]);

  const picks = !q && limit === PICKS_PER_PAGE && round === 0 ? first : list.picks;

  async function addFiles(input: HTMLInputElement) {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (!files.length) return;
    setError(null);
    setDone(null);
    setBusy("Preparing the photo…");
    const room = MAX_PHOTOS_AT_ONCE - pictures.length;
    const problems: string[] = [];
    const added: Picture[] = [];
    for (const file of files.slice(0, room)) {
      try {
        const blob = await shrinkPhoto(file);
        added.push({ id: nextId.current++, blob, url: URL.createObjectURL(blob) });
      } catch {
        problems.push(`${file.name} couldn't be opened as a photo.`);
      }
    }
    if (files.length > room) problems.push(`Only ${MAX_PHOTOS_AT_ONCE} photos at a time.`);
    setPictures((current) => [...current, ...added]);
    setError(problems.join(" ") || null);
    setBusy(null);
  }

  function drop(gone: readonly Picture[]) {
    for (const picture of gone) URL.revokeObjectURL(picture.url);
    setPictures((current) => current.filter((picture) => !gone.includes(picture)));
  }

  function choose(product: PhotoProduct) {
    setChosen(product);
    setError(null);
  }

  // Enter takes the product only when there's no doubt which one is meant.
  function chooseTyped() {
    if (list.q !== q) return;
    const exact = picks.products.filter((product) => isExactly(product, q));
    const sure = exact.length === 1 ? exact[0] : picks.total === 1 && !picks.closest ? picks.products[0] : undefined;
    if (sure) choose(sure);
  }

  async function save() {
    if (!chosen || !pictures.length) return;
    setError(null);
    setDone(null);
    const saved: Picture[] = [];
    const imageIds: string[] = [];
    let problem: string | null = null;
    for (const [index, picture] of pictures.entries()) {
      setBusy(pictures.length > 1 ? `Saving photo ${index + 1} of ${pictures.length}…` : "Saving…");
      try {
        const result = await call<SavedPhoto>("POST", new URLSearchParams({ product: chosen.id }).toString(), { body: picture.blob });
        saved.push(picture);
        if (result.added) imageIds.push(result.imageId);
      } catch (failure) {
        problem = failure instanceof TypeError ? "No connection. Check the internet and press Save again." : failure instanceof Error ? failure.message : "Try again.";
        break;
      }
    }
    setBusy(null);
    drop(saved);
    if (saved.length) {
      setDone({ product: chosen, imageIds, text: imageIds.length ? `${photoCount(imageIds.length)} saved to ${chosen.name} (${chosen.sku}).` : `${chosen.name} (${chosen.sku}) already has this photo.` });
      setRound((value) => value + 1);
    }
    if (problem) return setError(problem);
    setChosen(null);
    setText("");
    setLimit(PICKS_PER_PAGE);
    topRef.current?.scrollIntoView({ block: "start" });
  }

  async function undo() {
    if (!done) return;
    setBusy("Undoing…");
    setError(null);
    try {
      const params = new URLSearchParams({ product: done.product.id });
      for (const id of done.imageIds) params.append("image", id);
      await call("DELETE", params.toString());
      setDone({ ...done, imageIds: [], text: `Removed from ${done.product.name} (${done.product.sku}).` });
      setRound((value) => value + 1);
    } catch (failure) {
      setError(failure instanceof TypeError ? "No connection. Try again." : failure instanceof Error ? failure.message : "Try again.");
    }
    setBusy(null);
  }

  const missing = !pictures.length && !chosen ? "Add a photo and choose the product" : !pictures.length ? "Add a photo first" : !chosen ? "Choose the product" : null;

  return (
    <div className="min-h-svh">
      <main ref={topRef} className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-6 pb-28">
        <header className="flex flex-col gap-2 pb-2">
          <h1 className="text-3xl">Add product photos</h1>
          <p className="text-muted-foreground">
            {picks.done} of {picks.all} products have a photo
          </p>
          <div className="h-1.5 bg-muted" aria-hidden>
            <div className="h-full bg-primary" style={{ width: `${(picks.done / Math.max(1, picks.all)) * 100}%` }} />
          </div>
        </header>

        {done ? (
          <div role="status" className="flex items-center gap-3 bg-foreground px-4 py-3 text-background">
            <CircleCheck className="size-5 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 font-medium">{done.text}</p>
            {done.imageIds.length ? (
              <Button type="button" variant="secondary" className="h-11 px-4" disabled={busy !== null} onClick={() => void undo()}>
                Undo
              </Button>
            ) : null}
          </div>
        ) : null}

        <section aria-labelledby="photo-step" className="flex flex-col gap-3 bg-card p-4">
          <h2 id="photo-step" className="text-lg font-bold">1. Add the photo</h2>
          {pictures.length ? (
            <ul className="grid grid-cols-3 gap-2">
              {pictures.map((picture, index) => (
                <li key={picture.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture still on this phone */}
                  <img src={picture.url} alt={`Photo ${index + 1}`} className="aspect-4/5 w-full bg-muted object-cover" />
                  <button
                    type="button"
                    onClick={() => drop([picture])}
                    disabled={busy !== null}
                    aria-label={`Remove photo ${index + 1}`}
                    className="absolute top-0 right-0 grid size-11 place-items-center bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {pictures.length < MAX_PHOTOS_AT_ONCE ? (
            <div className="grid grid-cols-2 gap-2">
              <PictureButton icon={<Camera className="size-5" aria-hidden />} label="Take photo" capture disabled={busy !== null} onPick={addFiles} />
              <PictureButton icon={<ImagePlus className="size-5" aria-hidden />} label="Choose photo" disabled={busy !== null} onPick={addFiles} />
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">Front and back of the same product can go together.</p>
        </section>

        <section aria-labelledby="product-step" className="flex flex-col gap-3 bg-card p-4">
          <h2 id="product-step" className="text-lg font-bold">2. Choose the product</h2>
          {chosen ? (
            <div className="flex items-center gap-3 border-2 border-primary p-2 light:border-foreground">
              <ProductLine product={chosen} />
              <Button type="button" variant="secondary" className="h-11 px-4" disabled={busy !== null} onClick={() => setChosen(null)}>
                Change
              </Button>
            </div>
          ) : (
            <>
              <label className="relative">
                <span className="sr-only">Product name or code</span>
                <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    setLimit(PICKS_PER_PAGE);
                    setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") chooseTyped();
                  }}
                  placeholder="Product name or code"
                  maxLength={100}
                  autoComplete="off"
                  enterKeyHint="search"
                  className="h-12 pl-10 text-base md:text-base"
                />
              </label>
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {!q
                  ? picks.total
                    ? `${picks.total} products still need a photo`
                    : "Every product has a photo."
                  : !picks.total
                    ? `Nothing found for “${list.q}”. Try the brand, the kind of clothing or the code.`
                    : picks.closest
                      ? "No exact match. These are the closest."
                      : picks.corrected
                        ? `Showing “${picks.corrected}”`
                        : `${picks.total} found`}
              </p>
              <ul className="flex flex-col divide-y">
                {picks.products.map((product) => (
                  <li key={product.id}>
                    <button
                      type="button"
                      onClick={() => choose(product)}
                      disabled={busy !== null}
                      className="flex w-full items-center gap-3 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ProductLine product={product} />
                    </button>
                  </li>
                ))}
              </ul>
              {picks.total > picks.products.length && limit < MAX_PICKS ? (
                <Button type="button" variant="secondary" className="h-12 text-base" onClick={() => setLimit((value) => value + PICKS_PER_PAGE)}>
                  Show more
                </Button>
              ) : null}
            </>
          )}
        </section>
      </main>

      <div className="fixed inset-x-0 bottom-0 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </p>
          ) : null}
          <Button type="button" className="h-13 w-full text-base font-bold disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={busy !== null || missing !== null} onClick={() => void save()}>
            {busy ? <Spinner aria-hidden data-icon="inline-start" /> : missing ? null : <Check data-icon="inline-start" aria-hidden />}
            <span className="truncate">{busy ?? missing ?? `Save to ${chosen!.name}`}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function PictureButton({ icon, label, capture = false, disabled, onPick }: { icon: React.ReactNode; label: string; capture?: boolean; disabled: boolean; onPick: (input: HTMLInputElement) => Promise<void> }) {
  return (
    <label
      className={cn(
        "flex h-14 cursor-pointer items-center justify-center gap-2 bg-foreground font-semibold text-background hover:bg-foreground/85 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      {icon}
      {label}
      <input type="file" accept="image/*" capture={capture ? "environment" : undefined} multiple={!capture} disabled={disabled} className="sr-only" onChange={(event) => void onPick(event.currentTarget)} />
    </label>
  );
}

// Names repeat in this shop, so the code, colour and price are always there to tell two apart.
function ProductLine({ product }: { product: PhotoProduct }) {
  return (
    <>
      {product.image ? (
        <Image src={product.image} alt="" width={48} height={60} className="h-15 w-12 shrink-0 bg-muted object-cover" />
      ) : (
        <span className="grid h-15 w-12 shrink-0 place-items-center bg-muted text-muted-foreground">
          <Camera className="size-5" aria-hidden />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium break-words">{product.name}</span>
        <span className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{product.sku}</span>
          {` ${[titleCase(product.category), product.color, formatRs(product.pricePkr)].filter(Boolean).join(", ")}`}
        </span>
        {product.photos ? <span className="text-sm">Has {photoCount(product.photos)}</span> : null}
      </span>
    </>
  );
}
