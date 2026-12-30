import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppSidebar } from "@/components/admin/app-sidebar";
import { SiteHeader } from "@/components/admin/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { requireAdmin } from "@/auth/admin";
import { countNeedingHuman } from "@/conversations/admin-queries";
import { countWaitingOrders } from "@/orders/admin-queries";
import { signOut } from "../login/actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: { default: "Today · Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireAdmin();
  const [customers, orders, cookieStore] = await Promise.all([countNeedingHuman().catch(() => 0), countWaitingOrders().catch(() => ({ new: 0, chats: 0 })), cookies()]);
  // The menu remembers whether it was made narrow.
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={defaultOpen}>
        <AppSidebar counts={{ "/admin/orders": orders.new, "/admin/conversations": customers }} signOut={signOut} />
        <SidebarInset className="min-w-0">
          <SiteHeader customers={customers} orders={orders.new} waiting={customers + orders.chats} />
          {children}
        </SidebarInset>
        <Toaster />
      </SidebarProvider>
    </TooltipProvider>
  );
}
