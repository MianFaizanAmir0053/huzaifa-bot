import { CheckIcon } from "lucide-react";

// A real checkbox in the look of ui/checkbox. React resets a form after each save; the Base UI Checkbox keeps its own
// state through a reset while its hidden input goes back, so the next save would post a box the owner can't see.
export function NativeCheckbox(props: Omit<React.ComponentProps<"input">, "type" | "className">) {
  return (
    <span className="relative inline-flex size-5 shrink-0">
      <input
        type="checkbox"
        className="peer relative size-5 shrink-0 cursor-pointer appearance-none after:absolute after:-inset-3 border border-input transition-colors checked:border-primary checked:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
        {...props}
      />
      <CheckIcon className="pointer-events-none absolute inset-0 m-auto hidden size-4 text-primary-foreground peer-checked:block" aria-hidden="true" />
    </span>
  );
}
