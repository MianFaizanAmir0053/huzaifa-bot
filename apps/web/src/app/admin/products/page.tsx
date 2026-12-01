import { Download, Plus, Upload } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/auth/admin";
import { PRODUCT_SORTS, PRODUCT_STATUSES, STOCK_FILTERS, parseListParams, type RawParams } from "@/catalog/admin/product-list";
import { listAdminProducts } from "@/catalog/admin/queries";
import { NavLink } from "../_components/nav-link";
import "../catalog.css";
import { Pagination } from "./_components/pagination";
import { ProductTable } from "./_components/product-table";
import { SearchIndexPanel } from "./_components/search-index-panel";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseListParams(await searchParams);
  const { page, categories, totalProducts } = await listAdminProducts(params);
  const filtered = Boolean(params.q || params.status || params.category || params.stock !== "all");
  // The form's own fields must follow the address when a link changes it.
  const formKey = JSON.stringify({ ...params, page: 0 });

  return (
    <main className="admin-main">
      <div className="page-head">
        <h1>Products</h1>
        <div className="button-row">
          <NavLink className="button-link secondary-link" href="/admin/inventory">Inventory</NavLink>
          <NavLink className="button-link secondary-link" href="/admin/import"><Upload size={16} /> Import</NavLink>
          {/* A download, not a page: it must not be prefetched or handled by the router. */}
          <a className="button-link secondary-link" href="/admin/products/export" download><Download size={16} /> Export</a>
          <NavLink className="button-link" href="/admin/products/new"><Plus size={16} /> New product</NavLink>
        </div>
      </div>

      <Suspense fallback={null}>
        <SearchIndexPanel />
      </Suspense>

      <Form key={formKey} action="/admin/products" className="catalog-filters" role="search">
        <label className="filter-search">
          <span className="sr-only">Search products</span>
          <input name="q" type="search" defaultValue={params.q} placeholder="Search name, code, category or colour" maxLength={80} />
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={params.status}>
            <option value="">All statuses</option>
            {PRODUCT_STATUSES.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Category</span>
          <select name="category" defaultValue={params.category}>
            <option value="">All categories</option>
            {categories.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Stock</span>
          <select name="stock" defaultValue={params.stock}>
            {Object.entries(STOCK_FILTERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Sort by</span>
          <select name="sort" defaultValue={params.sort}>
            {Object.entries(PRODUCT_SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button type="submit" className="secondary">Apply</button>
        {filtered ? <Link className="clear-filters" href="/admin/products">Clear filters</Link> : null}
      </Form>

      {page.total === 0 ? <p className="empty-state">{totalProducts ? "No products match these filters." : "No products yet. Create the first one, or import a sheet."}</p> : null}
      <ProductTable key={`${formKey}${page.page}`} products={page.items} />
      <Pagination page={page} path="/admin/products" params={params} noun={page.total === 1 ? "product" : "products"} />
    </main>
  );
}
