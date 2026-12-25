import { Search } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import { requireAdmin } from "@/auth/admin";
import { filterInventory, inventoryTotals } from "@/catalog/admin/inventory";
import { LOW_STOCK, paginate, parseInventoryParams, type RawParams } from "@/catalog/admin/product-list";
import { listInventory } from "@/catalog/admin/queries";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NavTab, NavTabs } from "../_components/nav-link";
import { Pagination } from "../products/_components/pagination";
import { InventoryBoard } from "./inventory-board";

export const metadata: Metadata = { title: "Inventory" };

const FILTERS = { all: "All", low: "Low", out: "Sold out" } as const;

export default async function InventoryPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseInventoryParams(await searchParams);
  const rows = await listInventory();
  const page = paginate(filterInventory(rows, params), params.page, 100);
  const viewKey = JSON.stringify({ ...params, page: page.page });
  const filterHref = (stock: string) => `/admin/inventory?${new URLSearchParams({ ...(params.q ? { q: params.q } : {}), ...(stock === "all" ? {} : { stock }) })}`;

  return (
    <PageBody>
      <PageHeader title="Inventory" />
      <InventoryBoard key={viewKey} rows={page.items} totals={inventoryTotals(rows)}>
        <Form key={params.q} action="/admin/inventory" className="mb-4 flex max-w-xl gap-2" role="search">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search inventory</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input name="q" type="search" defaultValue={params.q} placeholder="Search name, code, colour or size" maxLength={80} className="pl-9" />
          </label>
          {params.stock !== "all" ? <input type="hidden" name="stock" value={params.stock} /> : null}
          <Button type="submit" variant="secondary">Search</Button>
        </Form>
        <NavTabs aria-label="Stock">
          {Object.entries(FILTERS).map(([value, label]) => (
            <NavTab key={value} href={filterHref(value)} active={params.stock === value}>
              {label}{value === "low" ? ` (1–${LOW_STOCK})` : ""}
            </NavTab>
          ))}
        </NavTabs>
      </InventoryBoard>
      {page.total === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>{rows.length ? "No sizes match these filters." : "No sizes yet. Add sizes to your products and they appear here."}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      <Pagination page={page} path="/admin/inventory" params={{ q: params.q, stock: params.stock }} noun={page.total === 1 ? "size" : "sizes"} />
    </PageBody>
  );
}
