"use client";

import { useLinkStatus } from "next/link";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

// Put inside a Link: a small spinner from the moment it's clicked until the new page is ready.
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className={cn("size-3.5", className)} /> : null;
}
