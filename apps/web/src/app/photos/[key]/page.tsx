import type { Metadata } from "next";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { isPhotoKey } from "@/photos/link";
import { listPhotoProducts } from "@/photos/list";
import { PICKS_PER_PAGE } from "@/photos/types";
import { WorkerTabs } from "./worker-tabs";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Product photos and sizes", robots: { index: false, follow: false }, referrer: "no-referrer" };

// The one page workers use: add a picture, choose the product it shows, save. Or, in its other tab, note the size of a
// product's last piece. The address is the pass.
export default async function PhotoPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const [{ key }, { tab }] = await Promise.all([params, searchParams]);
  if (!(await isPhotoKey(createSupabaseServiceClient(), key))) {
    return (
      <main className="flex min-h-svh flex-col justify-center gap-3 p-6 sm:p-12">
        <h1 className="text-4xl">This link doesn&apos;t work</h1>
        <p className="text-muted-foreground">Ask the shop owner for the new link.</p>
      </main>
    );
  }
  return <WorkerTabs photoKey={key} first={await listPhotoProducts("", PICKS_PER_PAGE)} start={tab === "sizes" ? "sizes" : "photos"} />;
}
