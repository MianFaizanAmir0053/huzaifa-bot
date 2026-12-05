import Link from "next/link";
import type { ComponentProps } from "react";
import type { VariantProps } from "class-variance-authority";
import { Button, buttonVariants } from "@/components/ui/button";

type LinkButtonProps = Omit<ComponentProps<typeof Link>, "className"> &
  VariantProps<typeof buttonVariants> & { className?: string };

// A shadcn Button that navigates: a Next Link styled as a button.
export function LinkButton({ variant, size, className, children, ...link }: LinkButtonProps) {
  return <Button variant={variant} size={size} className={className} nativeButton={false} render={<Link {...link} />}>{children}</Button>;
}

// For downloads and other plain anchors (CSV exports, wa.me).
export function AnchorButton({ variant, size, className, children, ...anchor }: ComponentProps<"a"> & VariantProps<typeof buttonVariants>) {
  return <Button variant={variant} size={size} className={className} nativeButton={false} render={<a {...anchor} />}>{children}</Button>;
}
