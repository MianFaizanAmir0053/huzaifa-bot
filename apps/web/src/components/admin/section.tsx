import { useId } from "react";
import { cn } from "@/lib/utils";

// One part of a long page: what it is on the left, its fields on the right. Stacked on smaller screens.
export function Section({ title, description, children, className }: { title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("grid gap-x-12 gap-y-5 border-t pt-6 xl:grid-cols-[18rem_minmax(0,1fr)]", className)}>
      <div className="flex flex-col gap-1.5">
        <h2 id={id} className="type-wide text-xl leading-tight font-bold">{title}</h2>
        {description ? <div className="max-w-[65ch] text-sm text-muted-foreground">{description}</div> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </section>
  );
}
