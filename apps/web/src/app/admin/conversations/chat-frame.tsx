"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/utils";

// The list and the open chat side by side, as in WhatsApp on a computer. Where there is no room for both, the list makes way
// for the chat. As high as the window, so that the reply box is always in view.
export function ChatFrame({ list, children, open }: { list: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  const segment = useSelectedLayoutSegment();
  const isOpen = open ?? Boolean(segment && !segment.startsWith("__"));
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 w-full md:h-dvh">
      <div className={cn("min-h-0 w-full flex-col border-r lg:flex lg:w-80 lg:shrink-0 xl:w-96", isOpen ? "hidden" : "flex")}>{list}</div>
      <div className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", isOpen ? "flex" : "hidden")}>{children}</div>
    </div>
  );
}
