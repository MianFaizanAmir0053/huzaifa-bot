import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings } from "@/shop/settings-store";
import { saveShopSettingsAction } from "./actions";
import { ShopForm } from "./shop-form";

export const metadata: Metadata = { title: "Shop info" };

export default async function ShopPage() {
  await requireAdmin();
  // No silent defaults here: saving an empty form over a temporarily unreadable file would erase it.
  const settings = await loadShopSettings(createSupabaseServiceClient()).catch(() => null);

  return (
    <PageBody>
      <PageHeader title="Shop info" description="What the WhatsApp assistant knows about your shop, and how it should talk. Prices and stock always come from Products." />
      {settings ? (
        <ShopForm key={JSON.stringify(settings).length} settings={settings} action={saveShopSettingsAction} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="text-destructive">Couldn&apos;t load the saved shop info right now. Refresh in a moment; nothing was changed.</AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
