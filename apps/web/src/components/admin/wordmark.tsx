import { cn } from "@/lib/utils";

// The shop's name, set as it is on the website.
export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("text-[17px] leading-none font-extrabold tracking-[-0.025em] whitespace-nowrap [font-stretch:122%]", className)}>Huzaifa Collection</span>;
}
