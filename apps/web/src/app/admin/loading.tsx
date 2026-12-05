import { PageBody } from "@/components/admin/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

// Shown instantly while any admin page loads its data (Suspense fallback for the admin segment).
export default function AdminLoading() {
  return (
    <PageBody>
      <div role="status" aria-busy="true" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        <span>Loading…</span>
      </div>
      <Skeleton className="h-8 w-56" aria-hidden />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-28 rounded-xl" />)}
      </div>
      <Skeleton className="h-72 rounded-xl" aria-hidden />
    </PageBody>
  );
}
