import Form from "next/form";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { filterInventory, inventoryTotals } from "@/catalog/admin/inventory";
import { LOW_STOCK, paginate, parseInventoryParams, type RawParams } from "@/catalog/admin/product-list";
import { listInventory } from "@/catalog/admin/queries";
import "../catalog.css";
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
    <main className="admin-main">
      <p className="breadcrumb"><Link href="/admin/products">Products</Link> / Inventory</p>
      <div className="page-head">
        <h1>Inventory</h1>
      </div>
      <InventoryBoard key={viewKey} rows={page.items} totals={inventoryTotals(rows)}>
        <nav className="tab-row" aria-label="Stock">
          {Object.entries(FILTERS).map(([value, label]) => (
            <Link key={value} href={filterHref(value)} aria-current={params.stock === value ? "page" : undefined}>{label}{value === "low" ? ` (1–${LOW_STOCK})` : ""}</Link>
          ))}
        </nav>
        <Form key={params.q} action="/admin/inventory" className="inventory-search" role="search">
          <label>
            <span className="sr-only">Search inventory</span>
            <input name="q" type="search" defaultValue={params.q} placeholder="Search name, code, colour or size" maxLength={80} />
          </label>
          {params.stock !== "all" ? <input type="hidden" name="stock" value={params.stock} /> : null}
          <button type="submit" className="secondary">Search</button>
        </Form>
      </InventoryBoard>
      {page.total === 0 ? (
        <p className="empty-state">{rows.length ? "No sizes match these filters." : "No sizes yet. Add sizes to your products and they appear here."}</p>
      ) : null}
      <Pagination page={page} path="/admin/inventory" params={{ q: params.q, stock: params.stock }} noun={page.total === 1 ? "size" : "sizes"} />
    </main>
  );
}
