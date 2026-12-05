import { Boxes, Download, PackageOpen, Plus, Search, Upload } from "lucide-react";
import Form from "next/form";
import { Suspense } from "react";
import { requireAdmin } from "@/auth/admin";
import { PRODUCT_SORTS, PRODUCT_STATUSES, STOCK_FILTERS, parseListParams, type RawParams } from "@/catalog/admin/product-list";
import { listAdminProducts } from "@/catalog/admin/queries";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LinkPending } from "./_components/link-pending";
import { Pagination } from "./_components/pagination";
import { ProductTable } from "./_components/product-table";
import { SearchIndexPanel } from "./_components/search-index-panel";

// Each filter takes half a row on a phone and its own width on bigger screens.
const filterClass = "min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:flex-none sm:basis-auto";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  // Staff open products to look after their photos; the rest of the catalog is the owner's.
  const admin = await requireAdmin("photos");
  const owner = admin.role === "owner";
  const params = parseListParams(await searchParams);
  const { page, categories, totalProducts } = await listAdminProducts(params);
  const filtered = Boolean(params.q || params.status || params.category || params.stock !== "all");
  // The form's own fields must follow the address when a link changes it.
  const formKey = JSON.stringify({ ...params, page: 0 });

  return (
    <PageBody>
      <PageHeader
        title="Products"
        description={owner ? undefined : "Open a product to add, reorder or remove its photos."}
        actions={
          owner ? (
          <>
            <LinkButton variant="outline" href="/admin/inventory">
              <Boxes data-icon="inline-start" aria-hidden="true" />
              Inventory
              <LinkPending />
            </LinkButton>
            <LinkButton variant="outline" href="/admin/import">
              <Upload data-icon="inline-start" aria-hidden="true" />
              Import
              <LinkPending />
            </LinkButton>
            {/* A download, not a page: it must not be prefetched or handled by the router. */}
            <AnchorButton variant="outline" href="/admin/products/export" download>
              <Download data-icon="inline-start" aria-hidden="true" />
              Export
            </AnchorButton>
            <LinkButton href="/admin/products/new">
              <Plus data-icon="inline-start" aria-hidden="true" />
              New product
              <LinkPending />
            </LinkButton>
          </>
          ) : null
        }
      />

      {owner ? (
        <Suspense fallback={null}>
          <SearchIndexPanel />
        </Suspense>
      ) : null}

      <div className="flex min-w-0 flex-col gap-3">
        <Form key={formKey} action="/admin/products" role="search" className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 basis-full sm:min-w-64 sm:flex-1 sm:basis-0">
            <span className="sr-only">Search products</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input name="q" type="search" defaultValue={params.q} placeholder="Search name, code, category or colour" maxLength={80} className="pl-8" />
          </label>
          <label className={filterClass}>
            <span className="sr-only">Status</span>
            <NativeSelect name="status" defaultValue={params.status} className="w-full">
              <NativeSelectOption value="">All statuses</NativeSelectOption>
              {PRODUCT_STATUSES.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
            </NativeSelect>
          </label>
          <label className={filterClass}>
            <span className="sr-only">Category</span>
            <NativeSelect name="category" defaultValue={params.category} className="w-full">
              <NativeSelectOption value="">All categories</NativeSelectOption>
              {categories.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
            </NativeSelect>
          </label>
          <label className={filterClass}>
            <span className="sr-only">Stock</span>
            <NativeSelect name="stock" defaultValue={params.stock} className="w-full">
              {Object.entries(STOCK_FILTERS).map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
            </NativeSelect>
          </label>
          <label className={filterClass}>
            <span className="sr-only">Sort by</span>
            <NativeSelect name="sort" defaultValue={params.sort} className="w-full">
              {Object.entries(PRODUCT_SORTS).map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
            </NativeSelect>
          </label>
          <div className="flex gap-2">
            <Button type="submit" variant="secondary">Apply</Button>
            {filtered ? <LinkButton variant="ghost" href="/admin/products">Clear filters</LinkButton> : null}
          </div>
        </Form>

        {page.total === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PackageOpen />
              </EmptyMedia>
              <EmptyDescription>{totalProducts ? "No products match these filters." : "No products yet. Create the first one, or import a sheet."}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        <ProductTable key={`${formKey}${page.page}`} products={page.items} selectable={owner} />
        <Pagination page={page} path="/admin/products" params={params} noun={page.total === 1 ? "product" : "products"} />
      </div>
    </PageBody>
  );
}
