"use client";

import { ArrowRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { refreshCandelaStatus } from "@/app/admin/candela/status-action";
import { cn } from "@/lib/utils";
import type { CandelaStatus } from "@/pos/status";

const DOT: Record<CandelaStatus["tone"], string> = { ok: "bg-foreground", off: "bg-muted-foreground", error: "bg-destructive" };

export function CandelaDot({ tone, className }: { tone: CandelaStatus["tone"]; className?: string }) {
  return <span className={cn("size-3 shrink-0 rounded-full", DOT[tone], className)} aria-hidden="true" />;
}

const StatusContext = createContext<CandelaStatus | null>(null);
export const useCandelaStatus = () => useContext(StatusContext);

// The menu and the phone's top bar show it on every page. They stay while pages change, so this looks again each minute.
export function CandelaStatusProvider({ initial, children }: { initial: CandelaStatus | null; children: React.ReactNode }) {
  const [status, setStatus] = useState(initial);
  // A page that refreshes itself brings a newer one.
  const [given, setGiven] = useState(initial);
  if (given !== initial) {
    setGiven(initial);
    setStatus(initial);
  }

  useEffect(() => {
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      // No connection: what is there stays.
      const now = await refreshCandelaStatus().catch(() => null);
      if (now) setStatus(now);
    };
    const timer = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  return <StatusContext value={status}>{children}</StatusContext>;
}

// The first line of Today: whether Candela's stock and prices come in, and since when not.
export function CandelaLine({ status }: { status: CandelaStatus }) {
  const { tone, title, lastUpdate, reason } = status;
  return (
    <Link
      href="/admin/candela"
      role={tone === "error" ? "alert" : undefined}
      className={cn("group flex min-h-16 items-center gap-4 px-4 py-3 sm:px-6", tone === "error" ? "bg-destructive/15 text-destructive" : "bg-muted")}
    >
      <CandelaDot tone={tone} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="font-semibold">{title}</strong>
        <span className={cn("text-sm", tone !== "error" && "text-muted-foreground")}>
          {lastUpdate ? `Last update ${lastUpdate.ago} (${lastUpdate.at}).` : "Stock and prices from the shop don't come in by themselves yet."}
          {tone === "error" && reason ? ` ${reason}` : null}
        </span>
      </span>
      <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

// What the connection is like, and if something is wrong, what and how to put it right.
export function CandelaState({ status: { tone, title, reason, steps } }: { status: CandelaStatus }) {
  return (
    <>
      <h2 className={cn("type-wide flex items-center gap-3 text-2xl leading-tight font-bold", tone === "error" && "text-destructive")}>
        <CandelaDot tone={tone} />
        {title}
      </h2>
      {reason ? <p className="max-w-[65ch]">{reason}</p> : null}
      {steps?.length ? (
        <ul className="flex max-w-[65ch] list-disc flex-col gap-1 pl-5">
          {steps.map((step) => <li key={step} className="break-words">{step}</li>)}
        </ul>
      ) : null}
    </>
  );
}

// At the right of "Candela" in the menu; only the dot when the menu is narrow.
export function CandelaMenuStatus() {
  const status = useCandelaStatus();
  if (!status) return null;
  const { tone, title, lastUpdate } = status;
  const error = tone === "error";
  return (
    <span
      title={title}
      className={cn(
        "type-narrow pointer-events-none absolute inset-y-0 right-2.5 flex items-center gap-1.5 text-xs whitespace-nowrap group-data-[collapsible=icon]:inset-y-auto group-data-[collapsible=icon]:top-1 group-data-[collapsible=icon]:right-1",
        error ? "font-bold text-destructive" : "text-muted-foreground",
      )}
    >
      <CandelaDot tone={tone} className="size-2" />
      <span className="sr-only">{title}. Last update: </span>
      <span className="group-data-[collapsible=icon]:hidden">{error ? "Error" : null}{error && lastUpdate ? " · " : null}{lastUpdate?.ago ?? (error ? null : "Not connected")}</span>
    </span>
  );
}

// On a phone the menu is out of sight, so the top bar says when something is wrong. `short`: there is no room for the word.
export function CandelaPhoneAlert({ short }: { short: boolean }) {
  const status = useCandelaStatus();
  if (status?.tone !== "error") return null;
  return (
    <Link href="/admin/candela" className="relative flex h-8 items-center gap-1.5 px-2 text-sm font-bold whitespace-nowrap text-destructive after:absolute after:-inset-y-1.5 after:inset-x-0">
      <CircleAlert className="size-5" aria-hidden="true" />
      <span className={cn(short && "sr-only")}>Candela</span>
      <span className="sr-only">: {status.title}</span>
    </Link>
  );
}
