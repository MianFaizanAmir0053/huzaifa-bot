"use client";

import { Search } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { NavLink } from "../_components/nav-link";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { ChatSummary } from "@/conversations/admin-queries";
import { findChats, VIEWS, viewOf, type View } from "@/conversations/views";
import { cn } from "@/lib/utils";

const TABS: Record<View, { label: string; empty: string }> = {
  reply: { label: "Needs reply", empty: "Nobody is waiting for you. The bot answers the rest." },
  off: { label: "Bot off", empty: "The bot is on in every chat." },
  on: { label: "Bot on", empty: "No chats with the bot on." },
  all: { label: "All", empty: "No customer has messaged yet. Chats show up here as soon as someone writes to the shop's WhatsApp." },
};
const SAYS = { customer: "", bot: "Bot: ", team: "Team: " };

function ChatRow({ chat, view, active }: { chat: ChatSummary; view: View; active: boolean }) {
  const needsReply = chat.group === "reply";
  // Its own tab says it already.
  const badge = view === chat.group ? null : needsReply ? "Needs reply" : chat.group === "off" ? "Bot off" : null;
  const note = chat.reason ?? (chat.waitsForAi ? "Waits for the AI" : null);
  return (
    <li className="border-b">
      <NavLink
        href={`/admin/conversations/${chat.id}?view=${view}`}
        aria-current={active ? "page" : undefined}
        className={cn("flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-card focus-visible:-outline-offset-2", active && "bg-secondary hover:bg-secondary")}
      >
        <span className="flex items-baseline justify-between gap-3">
          <strong className="truncate font-semibold">{chat.name}</strong>
          <span className="shrink-0 text-xs text-muted-foreground">{chat.ago}</span>
        </span>
        <span className="truncate text-sm text-muted-foreground">{chat.preview ? `${SAYS[chat.from ?? "customer"]}${chat.preview}` : "No messages"}</span>
        {badge || note ? (
          <span className="mt-0.5 flex min-w-0 items-center gap-2 text-sm">
            {badge ? <Badge variant={needsReply ? "default" : "outline"}>{badge}</Badge> : null}
            {note ? <span className="truncate">{note}</span> : null}
          </span>
        ) : null}
      </NavLink>
    </li>
  );
}

// Every chat, with a tab for each state and a search over all of them. Both work on what is here already, without a wait.
export function ChatList({ chats, more, problems }: { chats: ChatSummary[]; more: boolean; problems: string[] }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const [words, setWords] = useState("");
  // Without a tab in the address: who waits, or everybody when nobody does. It stays so when a message comes in meanwhile,
  // or the list would change under the finger.
  const [first] = useState<View>(() => (chats.some((chat) => chat.group === "reply") ? "reply" : "all"));
  const view = viewOf(params.get("view")) ?? first;
  const searching = words.trim() !== "";
  const shown = searching ? findChats(chats, words) : view === "all" ? chats : chats.filter((chat) => chat.group === view);
  const openId = pathname.split("/")[3];

  const pick = (next: View) => {
    setWords("");
    window.history.replaceState(null, "", `${pathname}?view=${next}`);
  };

  return (
    <>
      <div className="flex flex-col gap-3 px-4 pt-5">
        <h1 className="text-2xl leading-tight">Conversations</h1>
        {params.get("deleted") === "1" ? <p role="status" className="text-sm text-muted-foreground">The customer&apos;s data is deleted.</p> : null}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Name, number or message" aria-label="Search all chats" className="pl-9" />
        </div>
      </div>
      <div role="group" aria-label="Show chats" className="mt-1 flex shrink-0 gap-4 overflow-x-auto px-4 shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:none]">
        {VIEWS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={!searching && view === tab}
            onClick={() => pick(tab)}
            className="flex h-11 cursor-pointer items-center gap-1.5 border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:-outline-offset-2 aria-pressed:border-primary aria-pressed:text-foreground light:aria-pressed:border-foreground"
          >
            {TABS[tab].label}
            {tab === "all" ? null : <span className="type-narrow">{chats.filter((chat) => chat.group === tab).length}</span>}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {problems.length ? (
          <details className="border-b px-4 py-3 text-sm text-destructive">
            <summary className="cursor-pointer font-medium">Problems in the last 24 hours</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {problems.map((problem) => <li key={problem}>{problem}</li>)}
            </ul>
          </details>
        ) : null}
        {shown.length ? (
          <ul>{shown.map((chat) => <ChatRow key={chat.id} chat={chat} view={searching ? "all" : view} active={chat.id === openId} />)}</ul>
        ) : (
          <div className="flex flex-col items-start gap-3 px-4 py-8 text-sm text-muted-foreground">
            <p>{searching ? `No chat with “${words.trim()}”.` : TABS[view].empty}</p>
            {!searching && view !== "all" && chats.length ? (
              <button type="button" onClick={() => pick("all")} className="cursor-pointer font-medium text-foreground underline underline-offset-4 hover:text-signal">See all chats</button>
            ) : null}
          </div>
        )}
        {more && (searching || view === "all") ? <p className="px-4 py-4 text-sm text-muted-foreground">Only the newest chats are here. Older ones come back when the customer writes again.</p> : null}
      </div>
    </>
  );
}
