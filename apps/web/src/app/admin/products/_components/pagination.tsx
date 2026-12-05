import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageHref, type ListParams, type Page } from "@/catalog/admin/product-list";
import { LinkButton } from "@/components/admin/link-button";
import { Pagination as PaginationNav, PaginationContent, PaginationItem } from "@/components/ui/pagination";
import { LinkPending } from "./link-pending";

// "51–100 of 230 products" with links to the page before and after.
export function Pagination({ page, path, params, noun }: { page: Page<unknown>; path: string; params: Partial<ListParams>; noun: string }) {
  if (page.total === 0) return null;
  return (
    <PaginationNav aria-label="Pages" className="flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {page.from}–{page.to} of {page.total.toLocaleString("en-PK")} {noun}
      </p>
      {page.pageCount > 1 ? (
        <PaginationContent className="gap-1">
          {page.page > 1 ? (
            <PaginationItem>
              <LinkButton variant="outline" href={pageHref(path, params, page.page - 1)} rel="prev">
                <ChevronLeft data-icon="inline-start" />
                Previous
                <LinkPending />
              </LinkButton>
            </PaginationItem>
          ) : null}
          <PaginationItem>
            <span className="px-2 text-sm text-muted-foreground">
              Page {page.page} of {page.pageCount}
            </span>
          </PaginationItem>
          {page.page < page.pageCount ? (
            <PaginationItem>
              <LinkButton variant="outline" href={pageHref(path, params, page.page + 1)} rel="next">
                Next
                <LinkPending />
                <ChevronRight data-icon="inline-end" />
              </LinkButton>
            </PaginationItem>
          ) : null}
        </PaginationContent>
      ) : null}
    </PaginationNav>
  );
}
