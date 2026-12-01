import { NavLink } from "../../_components/nav-link";
import { pageHref, type ListParams, type Page } from "@/catalog/admin/product-list";

// "51–100 of 230 products" with links to the page before and after.
export function Pagination({ page, path, params, noun }: { page: Page<unknown>; path: string; params: Partial<ListParams>; noun: string }) {
  if (page.total === 0) return null;
  return (
    <nav className="pagination" aria-label="Pages">
      <span className="muted">{page.from}–{page.to} of {page.total.toLocaleString("en-PK")} {noun}</span>
      {page.pageCount > 1 ? (
        <span className="pagination-links">
          {page.page > 1 ? <NavLink className="button-link secondary-link" href={pageHref(path, params, page.page - 1)} rel="prev">Previous</NavLink> : null}
          <span className="muted">Page {page.page} of {page.pageCount}</span>
          {page.page < page.pageCount ? <NavLink className="button-link secondary-link" href={pageHref(path, params, page.page + 1)} rel="next">Next</NavLink> : null}
        </span>
      ) : null}
    </nav>
  );
}
