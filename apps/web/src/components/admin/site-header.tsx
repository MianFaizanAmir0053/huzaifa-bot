import { Menu } from "lucide-react";
import Link from "next/link";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { CandelaPhoneAlert } from "./candela-status";
import { Wordmark } from "./wordmark";

// On a phone the menu is out of sight: this bar opens it, and says when customers or new orders are waiting, or Candela has a
// problem. `waiting`: customers and orders together, where a customer with an order counts once.
export function SiteHeader({ customers, orders, waiting }: { customers: number; orders: number; waiting: number }) {
  // Today lists both.
  const href = customers && orders ? "/admin" : orders ? "/admin/orders" : "/admin/conversations";
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-1 border-b bg-background px-2 md:hidden">
      <SidebarTrigger>
        <Menu className="size-6" />
      </SidebarTrigger>
      <Link href="/admin" className="py-3">
        <Wordmark />
      </Link>
      <div className="mr-2 ml-auto flex items-center gap-2">
        <CandelaPhoneAlert short={waiting > 0} />
        {waiting ? (
          <Link href={href} className="relative flex h-8 items-center gap-1 bg-primary px-2.5 text-sm font-bold whitespace-nowrap text-primary-foreground after:absolute after:-inset-x-1 after:-inset-y-1.5">
            {waiting} <span className="max-[360px]:sr-only">waiting</span>
          </Link>
        ) : null}
      </div>
    </header>
  );
}
