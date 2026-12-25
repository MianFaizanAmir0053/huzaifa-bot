import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// One line that opens for the details.
export function Disclosure({ summary, children, className }: { summary: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <details className={cn("group/disclosure bg-card text-sm", className)}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 font-medium transition-colors select-none hover:bg-muted [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{summary}</span>
        <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open/disclosure:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col items-start gap-4 px-4 pt-2 pb-5 text-muted-foreground">{children}</div>
    </details>
  );
}
