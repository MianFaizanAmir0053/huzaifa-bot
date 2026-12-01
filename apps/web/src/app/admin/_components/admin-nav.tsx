"use client";

import { BarChart3, Boxes, FileUp, Home, MessageSquare, Package, Settings, ShoppingCart, Smartphone, Store, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { NavLink } from "./nav-link";

const GROUPS = [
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
      { href: "/admin/orders", label: "Orders", icon: ShoppingCart },
      { href: "/admin/customers", label: "Customers", icon: Users },
      { href: "/admin/conversations", label: "Conversations", icon: MessageSquare },
    ],
  },
  {
    label: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: Package },
      { href: "/admin/inventory", label: "Inventory", icon: Boxes },
      { href: "/admin/import", label: "Import", icon: FileUp },
    ],
  },
  {
    label: "Setup",
    items: [
      { href: "/admin/storefront", label: "Online store", icon: Store },
      { href: "/admin/shop", label: "Shop info", icon: Settings },
      { href: "/admin/whatsapp", label: "WhatsApp", icon: Smartphone },
    ],
  },
];

export function AdminNav({ waiting, newOrders }: { waiting: number; newOrders: number }) {
  const pathname = usePathname();
  const counts: Record<string, { value: number; label: string }> = {
    "/admin/orders": { value: newOrders, label: "new orders to confirm" },
    "/admin/conversations": { value: waiting, label: "waiting for a person" },
  };
  return (
    <nav className="admin-nav" aria-label="Admin">
      {GROUPS.map((group) => (
        <div key={group.label} className="admin-nav-group">
          <p>{group.label}</p>
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
            const count = counts[href];
            return (
              <NavLink key={href} href={href} aria-current={active ? "page" : undefined}>
                <Icon size={17} aria-hidden="true" />
                {label}
                {count?.value ? <span className="nav-count" aria-label={`${count.value} ${count.label}`}>{count.value}</span> : null}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
