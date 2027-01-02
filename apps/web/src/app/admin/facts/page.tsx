import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { MAX_PICKED } from "@/catalog/facts";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings } from "@/shop/settings-store";
import { loadPlainItems } from "@/storefront/catalog";
import { FactsBoard } from "./facts-board";
import { savedLines } from "./view";

export const metadata: Metadata = { title: "Product facts" };

export default async function FactsPage() {
  await requireAdmin();
  // Without the saved lines there is no form either: it could write over them.
  const loaded = await Promise.all([loadPlainItems(), loadShopSettings(createSupabaseServiceClient(), { fresh: true })]).catch(() => null);

  return (
    <PageBody>
      <PageHeader
        title="Product facts"
        description="Write down what the till doesn't know, such as neck or fabric. The bot says only what is written here. For the rest it says that the team will check."
      />
      {loaded ? (
        <FactsBoard saved={savedLines(loaded[0], loaded[1].productFacts)} maxPicked={MAX_PICKED} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="text-destructive">Couldn&apos;t load the saved facts right now. Refresh in a moment; nothing was changed.</AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
