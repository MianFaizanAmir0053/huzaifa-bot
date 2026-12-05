"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { tabsListVariants } from "@/components/ui/tabs";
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

// URL-driven filter tabs that look like a shadcn TabsList: each tab is a real link, so the server renders the filter.
export function NavTabs({ className, ...props }: ComponentProps<"nav">) {
  return <nav className={cn(tabsListVariants(), "h-auto max-w-full flex-wrap justify-start gap-0.5", className)} {...props} />;
}

export function NavTab({ active, className, ...props }: ComponentProps<typeof Link> & { active: boolean }) {
  return (
    <NavLink
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all outline-none hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:text-muted-foreground dark:hover:text-foreground",
        "aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm dark:aria-[current=page]:border-input dark:aria-[current=page]:bg-input/30 dark:aria-[current=page]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
