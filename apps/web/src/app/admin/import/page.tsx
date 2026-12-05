import { Download } from "lucide-react";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { getVisionEnvironment } from "@/config/env";
import { ImportWizard } from "./import-wizard";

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
            <AnchorButton variant="outline" href="/admin/import/template" download><Download aria-hidden="true" /> Download template</AnchorButton>
            <AnchorButton variant="outline" href="/admin/products/export" download><Download aria-hidden="true" /> Export products</AnchorButton>
          </>
        }
      />
      <ImportWizard aiEnabled={getVisionEnvironment().chatKeys.length > 0} />
    </PageBody>
  );
}
