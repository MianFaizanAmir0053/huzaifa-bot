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
      <Skeleton className="h-10 w-56" aria-hidden />
      <div className="flex flex-col gap-px" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-16 bg-card" />)}
      </div>
    </PageBody>
  );
}
