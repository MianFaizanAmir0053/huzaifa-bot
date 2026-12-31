"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type ComponentProps } from "react";

// A line of links that slides sideways on phones, with the picked one in view. `current` says which that is.
export function SlidingRow({ current, children, ...props }: ComponentProps<"ul"> & { current: string }) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const picked = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (row.current) row.current.scrollLeft = picked ? picked.offsetLeft - (row.current.clientWidth - picked.offsetWidth) / 2 : 0;
  }, [current]);
  return <ul ref={row} {...props}>{children}</ul>;
}

export function SortSelect({ value, options }: { value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="sort-select" data-busy={pending ? "" : undefined}>
      <span>Sort</span>
      <select
        key={value}
        defaultValue={value}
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

// `total`: the items the filters leave. `picked`: how many filters are on.
export function FilterSheet({ total, picked, children }: { total: number; picked: number; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className="button filter-button" onClick={() => dialog.current?.showModal()}>
        <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" /> Filter{picked ? <span className="filter-count">{picked}<span className="sr-only"> on</span></span> : null}
      </button>
      <dialog ref={dialog} className="side-sheet" aria-label="Filters" onClick={(event) => event.target === event.currentTarget && close()}>
        <div className="sheet-body">
          <div className="sheet-head">
            <h2>Filter</h2>
            <button type="button" className="icon-plain" onClick={close} aria-label="Close filters"><X size={24} strokeWidth={1.75} /></button>
          </div>
          {children}
          <div className="sheet-foot"><button type="button" className="button go wide" onClick={close}>{total === 1 ? "Show 1 item" : `Show ${total.toLocaleString("en")} items`}</button></div>
        </div>
      </dialog>
    </>
  );
}
