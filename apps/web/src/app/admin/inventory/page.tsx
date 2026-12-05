import { Boxes, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { filterInventory, inventoryTotals } from "@/catalog/admin/inventory";
import { LOW_STOCK, paginate, parseInventoryParams, type RawParams } from "@/catalog/admin/product-list";
import { listInventory } from "@/catalog/admin/queries";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Pagination } from "../products/_components/pagination";
import { InventoryBoard } from "./inventory-board";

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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Links, not tabs: each filter is its own address. */}
          <nav className="inline-flex h-8 w-fit max-w-full items-center rounded-lg bg-muted p-[3px] text-muted-foreground" aria-label="Stock">
            {Object.entries(FILTERS).map(([value, label]) => (
              <Link
                key={value}
                href={filterHref(value)}
                aria-current={params.stock === value ? "page" : undefined}
                className="inline-flex h-full items-center justify-center rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all outline-none hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm dark:text-muted-foreground dark:aria-[current=page]:border-input dark:aria-[current=page]:bg-input/30 dark:aria-[current=page]:text-foreground"
              >
                {label}{value === "low" ? ` (1–${LOW_STOCK})` : ""}
              </Link>
            ))}
          </nav>
          <Form key={params.q} action="/admin/inventory" className="flex w-full gap-2 sm:max-w-sm" role="search">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Search inventory</span>
              <Input name="q" type="search" defaultValue={params.q} placeholder="Search name, code, colour or size" maxLength={80} />
            </label>
            {params.stock !== "all" ? <input type="hidden" name="stock" value={params.stock} /> : null}
            <Button type="submit" variant="outline"><Search aria-hidden="true" /> Search</Button>
          </Form>
        </div>
      </InventoryBoard>
      {page.total === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Boxes aria-hidden="true" /></EmptyMedia>
            <EmptyDescription>{rows.length ? "No sizes match these filters." : "No sizes yet. Add sizes to your products and they appear here."}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      <Pagination page={page} path="/admin/inventory" params={{ q: params.q, stock: params.stock }} noun={page.total === 1 ? "size" : "sizes"} />
    </PageBody>
  );
}
