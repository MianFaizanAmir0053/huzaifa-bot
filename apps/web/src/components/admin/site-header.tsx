"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ADMIN_NAV, OTHER_PAGES, isActive } from "./app-sidebar";

// The bar over every admin page: sidebar toggle and where you are. Pages deeper than a section (one product, one
// order) end in "Details"; the page itself names the item in its title. home: where "Admin" leads (staff have no
// Today page).
export function SiteHeader({ home = "/admin" }: { home?: string }) {
  const pathname = usePathname();
  const section = [...ADMIN_NAV.flatMap((group) => group.items), ...OTHER_PAGES].find((item) => item.href !== "/admin" && isActive(pathname, item.href));
  const deeper = section && pathname !== section.href ? (pathname.endsWith("/new") ? "New" : "Details") : null;
  const crumbs = [
    { label: "Admin", href: home },
    ...(section ? [{ label: section.label, href: section.href }] : [{ label: "Today", href: "/admin" }]),
    ...(deeper ? [{ label: deeper, href: pathname }] : []),
  ];

  return (
    <header className="sticky top-0 z-10 flex print:hidden h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      <Breadcrumb>
        <BreadcrumbList>
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.label}>
              {index > 0 ? <BreadcrumbSeparator className={index === 1 ? "hidden md:block" : undefined} /> : null}
              <BreadcrumbItem className={index === 0 ? "hidden md:block" : undefined}>
                {index === crumbs.length - 1 ? <BreadcrumbPage>{crumb.label}</BreadcrumbPage> : <BreadcrumbLink render={<Link href={crumb.href} />}>{crumb.label}</BreadcrumbLink>}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  );
}
