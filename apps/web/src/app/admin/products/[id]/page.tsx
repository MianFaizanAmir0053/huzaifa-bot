import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { getAdminProduct } from "@/catalog/admin/queries";
import { getPublishBlockers } from "@/catalog/admin/validation";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Section } from "@/components/admin/section";
import { ProductStatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { getVisionEnvironment } from "@/config/env";
import { productHref } from "@/storefront/types";
import { deleteProduct, deleteProductImage, duplicateProduct, moveProductImage, saveVariants, setProductStatus, updateProduct } from "../actions";
import { ActionButton } from "../_components/action-button";
import { DeletePanel } from "../_components/delete-panel";
import { ImageUploader } from "../_components/image-uploader";
import { ProductForm } from "../_components/product-form";
import { SuggestionsPanel } from "../_components/suggestions-panel";
import { VariantsEditor } from "../_components/variants-editor";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const product = await getAdminProduct(id);
  if (!product) notFound();

  const aiEnabled = getVisionEnvironment().chatKeys.length > 0;
  const blockers = getPublishBlockers({ ...product, variantCount: product.variants.length });

  return (
    <PageBody>
      <PageHeader
        back={{ href: "/admin/products", label: "Products" }}
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{product.sku}</span>
            <ProductStatusBadge status={product.status} />
          </span>
        }
        actions={
          product.status === "active" ? (
            <AnchorButton variant="secondary" href={productHref(product.sku)} target="_blank" rel="noopener">View on website</AnchorButton>
          ) : null
        }
      />

      <Section
        title="Visibility"
        description={
          product.status === "active"
            ? "Live. It's on the website and the bot can offer it to customers."
            : blockers.length
              ? "Before you can publish it:"
              : "Ready to publish."
        }
      >
        {product.status !== "active" && blockers.length ? (
          <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-primary light:marker:text-foreground">
            {blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-start gap-2">
          {product.status !== "active" ? (
            <ActionButton action={setProductStatus.bind(null, product.id, "active")} label="Publish" pendingLabel="Publishing…" />
          ) : (
            <ActionButton action={setProductStatus.bind(null, product.id, "draft")} label="Move to draft" variant="secondary" />
          )}
          {product.status !== "archived" ? (
            <ActionButton
              action={setProductStatus.bind(null, product.id, "archived")}
              label="Archive"
              variant="secondary"
              confirmText="Archive this product? It leaves the store and the bot stops offering it. You can restore it later."
            />
          ) : null}
          <ActionButton action={duplicateProduct.bind(null, product.id, "copy")} label="Duplicate" pendingLabel="Copying…" variant="secondary" />
          <ActionButton action={duplicateProduct.bind(null, product.id, "color")} label="Add another colour" pendingLabel="Copying…" variant="secondary" />
        </div>
      </Section>

      <Section
        title="Images"
        description={
          product.images.some((image) => image.sample)
            ? "This is a sample picture. It goes when you add a real photo."
            : `${product.images.length ? "" : "No photo yet: customers see a drawing until you add one. "}The first image is the cover the bot sends.`
        }
      >
        {product.images.length ? (
          <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">
            {product.images.map((image, index) => (
              <li key={image.id} className="relative flex flex-col bg-card">
                {/* eslint-disable-next-line @next/next/no-img-element -- public Supabase URL */}
                <img src={image.url} alt={`${product.name} image ${index + 1}`} loading="lazy" className="aspect-4/5 w-full bg-muted object-cover" />
                {image.sample || index === 0 ? <Badge variant="secondary" className="absolute top-0 left-0">{image.sample ? "Sample" : "Cover"}</Badge> : null}
                <div className="flex flex-wrap items-start justify-end">
                  {index > 0 ? (
                    <ActionButton action={moveProductImage.bind(null, product.id, image.id, "up")} variant="icon" ariaLabel="Move image earlier">
                      <ArrowLeft />
                    </ActionButton>
                  ) : null}
                  {index < product.images.length - 1 ? (
                    <ActionButton action={moveProductImage.bind(null, product.id, image.id, "down")} variant="icon" ariaLabel="Move image later">
                      <ArrowRight />
                    </ActionButton>
                  ) : null}
                  <ActionButton action={deleteProductImage.bind(null, product.id, image.id)} variant="icon" ariaLabel="Delete image" confirmText="Delete this image?">
                    <Trash2 />
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        <ImageUploader productId={product.id} aiEnabled={aiEnabled} />
      </Section>

      <SuggestionsPanel productId={product.id} productName={product.name} category={product.category} images={product.images} aiEnabled={aiEnabled} />

      <Section
        title="Sizes and stock"
        description={`Customers are told a size is available only when stock is above 0. Exact counts are never shared.${product.notedSize ? ` Keep "Ask us" in the list at 0: new pieces are counted there, not as ${product.notedSize}.` : ""}`}
      >
        {/* Keyed by the saved values: after a save the editor restarts from the new stock. */}
        <VariantsEditor key={JSON.stringify(product.variants)} action={saveVariants.bind(null, product.id)} variants={product.variants} />
      </Section>

      <Section title="Details">
        {/* Remount on change so uncontrolled inputs never hold stale values (e.g. after AI fill). */}
        <ProductForm key={product.updatedAt} action={updateProduct.bind(null, product.id)} defaults={product} submitLabel="Save details" />
      </Section>

      <DeletePanel sku={product.sku} archived={product.status === "archived"} action={deleteProduct.bind(null, product.id)} />
    </PageBody>
  );
}
