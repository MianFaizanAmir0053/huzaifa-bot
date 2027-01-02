"use client";

import { Boxes, ChartColumn, CircleQuestionMark, CircleUser, ExternalLink, FileUp, Globe, House, LogOut, MessageSquare, NotebookPen, Package, ScanBarcode, Shirt, Store, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { WhatsAppIcon } from "@/app/(store)/_components/whatsapp-icon";
import { ThemeIcon, ThemeLabel } from "@/components/theme-switch";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { switchTheme } from "@/lib/theme";
import { CandelaMenuStatus } from "./candela-status";
import { Wordmark } from "./wordmark";

type NavItem = { href: string; label: string; icon: ComponentType };

// The day's work, then the catalog, then what is set up once.
const NAV: NavItem[][] = [
  [
    { href: "/admin", label: "Today", icon: House },
    { href: "/admin/orders", label: "Orders", icon: Package },
    { href: "/admin/conversations", label: "Conversations", icon: MessageSquare },
    { href: "/admin/customers", label: "Customers", icon: Users },
    { href: "/admin/analytics", label: "Analytics", icon: ChartColumn },
  ],
  [
    { href: "/admin/products", label: "Products", icon: Shirt },
    { href: "/admin/facts", label: "Product facts", icon: NotebookPen },
    { href: "/admin/questions", label: "Bot didn't know", icon: CircleQuestionMark },
    { href: "/admin/inventory", label: "Inventory", icon: Boxes },
    { href: "/admin/import", label: "Import", icon: FileUp },
    { href: "/admin/candela", label: "Candela", icon: ScanBarcode },
  ],
  [
    { href: "/admin/storefront", label: "Website", icon: Globe },
    { href: "/admin/shop", label: "Shop info", icon: Store },
    { href: "/admin/whatsapp", label: "WhatsApp", icon: WhatsAppIcon },
  ],
];

function isActive(pathname: string, href: string): boolean {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function MenuEntry({ label, icon: Icon, count, status, ...button }: { label: ReactNode; icon: ComponentType; count?: number; status?: ReactNode } & ComponentProps<typeof SidebarMenuButton>) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton tooltip={{ children: label }} {...button}>
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
      {count ? (
        <SidebarMenuBadge>
          {count}
          <span className="sr-only"> waiting for you</span>
        </SidebarMenuBadge>
      ) : null}
      {status}
    </SidebarMenuItem>
  );
}

export function AppSidebar({ counts, signOut }: { counts: Partial<Record<string, number>>; signOut: () => Promise<void> }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  // On a phone the menu covers the page, so it goes away once something is chosen.
  const page = (href: string) => ({
    isActive: isActive(pathname, href),
    onClick: () => setOpenMobile(false),
    render: <Link href={href} aria-current={isActive(pathname, href) ? "page" : undefined} />,
  });

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex-row items-center justify-between">
        <Link href="/admin" onClick={() => setOpenMobile(false)} className="px-2.5 py-2 group-data-[collapsible=icon]:hidden">
          <Wordmark />
        </Link>
        <SidebarTrigger>{isMobile ? <X className="size-6" /> : undefined}</SidebarTrigger>
      </SidebarHeader>
      <SidebarContent className="gap-4">
        {NAV.map((items) => (
          <SidebarGroup key={items[0]!.href} className="py-0">
            <SidebarMenu>
              {items.map(({ href, label, icon }) => <MenuEntry key={href} label={label} icon={icon} count={counts[href]} status={href === "/admin/candela" ? <CandelaMenuStatus /> : null} {...page(href)} />)}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu className="text-muted-foreground">
          <MenuEntry label="View website" icon={ExternalLink} render={<a href="/" target="_blank" rel="noopener" />} />
          <MenuEntry label={<ThemeLabel />} icon={ThemeIcon} onClick={switchTheme} />
          <MenuEntry label="Account" icon={CircleUser} {...page("/admin/account")} />
          <MenuEntry label="Sign out" icon={LogOut} onClick={() => void signOut()} />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
