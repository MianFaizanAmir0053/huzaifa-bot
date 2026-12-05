import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { createProduct } from "../actions";
import { ProductForm } from "../_components/product-form";

export default async function NewProductPage() {
  await requireAdmin();

  return (
    <PageBody className="mx-auto w-full max-w-5xl">
      <PageHeader title="New product" description="Saved as a draft. Add images and sizes on the next screen, then publish." />
      <Card>
        <CardContent>
          <ProductForm action={createProduct} submitLabel="Create draft" />
        </CardContent>
      </Card>
    </PageBody>
  );
}
