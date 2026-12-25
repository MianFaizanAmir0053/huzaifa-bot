import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { createProduct } from "../actions";
import { ProductForm } from "../_components/product-form";

export const metadata: Metadata = { title: "New product" };

export default async function NewProductPage() {
  await requireAdmin();

  return (
    <PageBody>
      <PageHeader back={{ href: "/admin/products", label: "Products" }} title="New product" description="Saved as a draft. Add images and sizes on the next screen, then publish." />
      <div className="max-w-3xl border-t pt-6">
        <ProductForm action={createProduct} submitLabel="Create draft" />
      </div>
    </PageBody>
  );
}
