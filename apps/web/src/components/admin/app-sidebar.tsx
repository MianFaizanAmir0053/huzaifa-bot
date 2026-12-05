"use client";

import { BarChart3, Boxes, ChevronsUpDown, ExternalLink, FileUp, Home, KeyRound, LayoutTemplate, LogOut, Megaphone, MessageSquare, Package, Settings, ShoppingCart, Smartphone, Store, Users, UsersRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROLE_LABELS, STAFF_HOME, type AdminRole } from "@/auth/roles";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

// staff: staff see it too (orders, and products for their photos). Everything else is the owner's.
type NavItem = { href: string; label: string; icon: typeof Home; staff?: boolean };

export const ADMIN_NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/admin", label: "Today", icon: Home },
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Sales",
    items: [
      { href: "/admin/orders", label: "Orders", icon: ShoppingCart, staff: true },
      { href: "/admin/customers", label: "Customers", icon: Users },
      { href: "/admin/conversations", label: "Conversations", icon: MessageSquare },
    ],
  },
  {
    label: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: Package, staff: true },
      { href: "/admin/inventory", label: "Inventory", icon: Boxes },
      { href: "/admin/import", label: "Import", icon: FileUp },
    ],
  },
  {
    label: "Marketing",
    items: [
      { href: "/admin/landing-pages", label: "Landing pages", icon: LayoutTemplate },
      { href: "/admin/influencers", label: "Influencers", icon: Megaphone },
    ],
  },
  {
    label: "Setup",
    items: [
      { href: "/admin/storefront", label: "Online store", icon: Store },
      { href: "/admin/shop", label: "Shop info", icon: Settings },
      { href: "/admin/whatsapp", label: "WhatsApp", icon: Smartphone },
      { href: "/admin/team", label: "Team", icon: UsersRound },
    ],
  },
];

// Pages outside the menu, for the page header.
export const OTHER_PAGES: NavItem[] = [{ href: "/admin/account", label: "Account", icon: KeyRound, staff: true }];

function navFor(role: AdminRole) {
  return ADMIN_NAV.map((group) => ({ ...group, items: group.items.filter((item) => role === "owner" || item.staff) })).filter((group) => group.items.length > 0);
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({ email, role, counts, signOut }: { email: string; role: AdminRole; counts: Partial<Record<string, number>>; signOut: () => Promise<void> }) {
  const pathname = usePathname();
  const home = role === "owner" ? "/admin" : STAFF_HOME;
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href={home} />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground">H</div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">Huzaifa Collection</span>
                <span className="truncate text-xs text-muted-foreground">Commerce desk</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navFor(role).map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map(({ href, label, icon: Icon }) => {
                const count = counts[href];
                return (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton isActive={isActive(pathname, href)} tooltip={label} render={<Link href={href} aria-current={isActive(pathname, href) ? "page" : undefined} />}>
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                    {count ? <SidebarMenuBadge>{count}</SidebarMenuBadge> : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}>
                <Avatar className="size-8 rounded-lg">
                  <AvatarFallback className="rounded-lg">{email.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{ROLE_LABELS[role]}</span>
                  <span className="truncate text-xs text-muted-foreground">{email}</span>
                </div>
                <ChevronsUpDown className="ml-auto size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-56" side="top" align="end">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href="/admin/account" />}>
                  <KeyRound />
                  Account and password
                </DropdownMenuItem>
                <DropdownMenuItem render={<a href="/" target="_blank" rel="noopener" />}>
                  <ExternalLink />
                  View store
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void signOut()}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
