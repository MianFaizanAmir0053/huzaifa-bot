import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg text-sm font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover disabled:bg-secondary disabled:text-muted-foreground disabled:opacity-100",
        outline:
          "border border-input hover:bg-accent aria-expanded:bg-accent",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-accent aria-expanded:bg-accent",
        ghost:
          "hover:bg-accent aria-expanded:bg-accent",
        destructive:
          "bg-destructive/20 text-destructive hover:bg-destructive/30",
        link: "text-foreground underline underline-offset-4 hover:text-primary",
      },
      size: {
        // On a touch screen every button is at least 44px high.
        default: "h-10 gap-2 px-4 pointer-coarse:min-h-11",
        xs: "h-8 gap-1 px-2.5 text-xs pointer-coarse:min-h-11",
        sm: "h-9 gap-1.5 px-3 pointer-coarse:min-h-11",
        lg: "h-12 gap-2 px-6 text-base",
        icon: "size-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        "icon-xs": "size-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        "icon-sm": "size-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
