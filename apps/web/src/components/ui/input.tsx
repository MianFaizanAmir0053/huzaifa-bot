import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base transition-colors placeholder:text-muted-foreground/75 hover:border-muted-foreground focus-visible:-outline-offset-1 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm pointer-coarse:min-h-11",
        type === "file" && "cursor-pointer pl-0 text-muted-foreground file:mr-3 file:h-full file:cursor-pointer file:border-0 file:bg-secondary file:px-4 file:text-sm file:font-medium file:text-foreground hover:file:bg-accent",
        className
      )}
      {...props}
    />
  )
}

export { Input }
