"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

function PendingHint() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="ml-1 inline-block size-3.5 align-[-0.125em]" /> : null;
}

// A Link that shows a small spinner from the moment it's clicked until the new page is ready.
export function NavLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <PendingHint />
    </Link>
  );
}

// Filter tabs: each one is a real link with its own address, so the server renders the filter. In a narrow window the row
// scrolls, and the tab it cuts off says so; a scroll bar would sit on the line below the tabs.
export function NavTabs({ className, ...props }: ComponentProps<"nav">) {
  return <nav className={cn("flex max-w-full gap-6 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:none]", className)} {...props} />;
}

export function NavTab({ active, className, ...props }: ComponentProps<typeof Link> & { active: boolean }) {
  return (
    <NavLink
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center gap-1.5 border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:-outline-offset-2 aria-[current=page]:border-primary light:aria-[current=page]:border-foreground aria-[current=page]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
