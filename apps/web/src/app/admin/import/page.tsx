import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { getVisionEnvironment } from "@/config/env";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Import" };

// Reading a photo with AI can take up to a minute.
export const maxDuration = 60;

export default async function ImportPage() {
  await requireAdmin();
  return (
    <PageBody>
      <PageHeader
        title="Import products"
        actions={
          <>
            {/* Downloads, not pages: they must not be prefetched or handled by the router. */}
            <AnchorButton variant="secondary" href="/admin/import/template" download>Download template</AnchorButton>
            <AnchorButton variant="secondary" href="/admin/products/export" download>Export products</AnchorButton>
          </>
        }
      />
      <ImportWizard aiEnabled={getVisionEnvironment().chatKeys.length > 0} />
    </PageBody>
  );
}
