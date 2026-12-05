import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppSidebar } from "@/components/admin/app-sidebar";
import { SiteHeader } from "@/components/admin/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { requireTeamMember } from "@/auth/admin";
import { STAFF_HOME } from "@/auth/roles";
import { countNeedingHuman } from "@/conversations/admin-queries";
import { countNewOrders } from "@/orders/admin-queries";
import { signOut } from "../login/actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The owner and staff share the frame; each page checks what it allows.
  const admin = await requireTeamMember();
  const [waiting, newOrders, cookieStore] = await Promise.all([
    admin.role === "owner" ? countNeedingHuman().catch(() => 0) : 0,
    countNewOrders().catch(() => 0),
    cookies(),
  ]);
  // The sidebar remembers whether it was collapsed.
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <TooltipProvider>
      {/* A printed order slip is the page alone, without the sidebar or its space. */}
      <SidebarProvider defaultOpen={defaultOpen} className="print:[&_[data-slot=sidebar]]:hidden">
        <AppSidebar email={admin.email} role={admin.role} counts={{ "/admin/orders": newOrders, "/admin/conversations": waiting }} signOut={signOut} />
        <SidebarInset className="min-w-0">
          <SiteHeader home={admin.role === "owner" ? "/admin" : STAFF_HOME} />
          {children}
        </SidebarInset>
        <Toaster />
      </SidebarProvider>
    </TooltipProvider>
  );
}
