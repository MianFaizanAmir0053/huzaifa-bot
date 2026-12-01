"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";

export function SortSelect({ value, options }: { value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="sort-select">
      <span>Sort</span>
      <select
        key={value}
        defaultValue={value}
        aria-busy={pending}
        onChange={(event) => {
          const href = options.find((option) => option.value === event.target.value)?.href;
          if (href) startTransition(() => router.push(href, { scroll: false }));
        }}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

// On phones the filters open over the page; on wider screens they sit beside the products instead.
export function FilterSheet({ count, children }: { count: number; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="button ghost small filter-button" onClick={() => dialog.current?.showModal()}>
        <SlidersHorizontal size={16} aria-hidden="true" /> Filter{count ? ` (${count})` : ""}
      </button>
      <dialog ref={dialog} className="side-sheet left" aria-label="Filters" onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}>
        <div className="sheet-body">
          <div className="sheet-head">
            <h2>Filter</h2>
            <button type="button" className="icon-plain" onClick={() => dialog.current?.close()} aria-label="Close filters"><X size={22} /></button>
          </div>
          {children}
          <div className="sheet-foot"><button type="button" className="button wide" onClick={() => dialog.current?.close()}>Show results</button></div>
        </div>
      </dialog>
    </>
  );
}
