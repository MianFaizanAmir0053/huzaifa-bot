import { Download } from "lucide-react";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { getVisionEnvironment } from "@/config/env";
import "../catalog.css";
import { ImportWizard } from "./import-wizard";

// Reading a photo with AI can take up to a minute.
export const maxDuration = 60;

export default async function ImportPage() {
  await requireAdmin();
  return (
    <main className="admin-main">
      <p className="breadcrumb"><Link href="/admin/products">Products</Link> / Import</p>
      <div className="page-head">
        <h1>Import products</h1>
        <div className="button-row">
          {/* Downloads, not pages: they must not be prefetched or handled by the router. */}
          <a className="button-link secondary-link" href="/admin/import/template" download><Download size={16} aria-hidden="true" /> Download template</a>
          <a className="button-link secondary-link" href="/admin/products/export" download><Download size={16} aria-hidden="true" /> Export products</a>
        </div>
      </div>
      <ImportWizard aiEnabled={getVisionEnvironment().geminiKeys.length > 0} />
    </main>
  );
}
