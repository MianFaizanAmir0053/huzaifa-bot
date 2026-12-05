import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export type ActionState = { error?: string; message?: string };

// The result of a form or button, under it. Errors are announced at once, confirmations politely.
export function FormStatus({ state, className }: { state: ActionState; className?: string }) {
  if (state.error) {
    return (
      <p role="alert" className={cn("flex items-start gap-1.5 text-sm text-destructive", className)}>
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{state.error}</span>
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="status" className={cn("flex items-start gap-1.5 text-sm text-muted-foreground", className)}>
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{state.message}</span>
      </p>
    );
  }
  return null;
}
