import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  // The list this page was opened from.
  back?: { href: string; label: string };
  className?: string;
};

// The top of every admin page: title, an optional line under it, and the page's main actions on the right.
export function PageHeader({ title, description, actions, back, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col items-start gap-4", className)}>
      {back ? (
        <Link href={back.href} className="-my-2 flex items-center gap-1.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" /> {back.label}
        </Link>
      ) : null}
      <div className="flex w-full flex-wrap items-start justify-between gap-x-8 gap-y-5">
        <div className="min-w-0 space-y-2.5">
          <h1 className="text-3xl leading-[1.08] break-words md:text-4xl md:leading-[1.08]">{title}</h1>
          {description ? <div className="max-w-[65ch] text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

// The page's content column; every admin page wraps its body in this.
export function PageBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-6 pb-12 md:px-10 md:pt-10", className)}>{children}</div>;
}

// The save button of a long form, always in view at the bottom. As wide as PageBody.
export function SaveBar({ children }: { children: React.ReactNode }) {
  return <div data-sticky-bar className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background px-4 py-3 md:-mx-10 md:px-10">{children}</div>;
}
