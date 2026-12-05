import { ArrowDown, ArrowUp, CircleAlert, ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { getAdminProduct, type AdminProduct } from "@/catalog/admin/queries";
import { getPublishBlockers } from "@/catalog/admin/validation";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { ProductStatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { getVisionEnvironment } from "@/config/env";
import { dropsHoldingProduct } from "@/landing/admin-queries";
import { KARACHI_DATE_TIME } from "@/landing/pages";
import { formatRs, productHref } from "@/storefront/types";
import { deleteProduct, deleteProductImage, duplicateProduct, moveProductImage, saveVariants, setProductStatus, updateProduct } from "../actions";
import { ActionButton } from "../_components/action-button";
import { DeletePanel } from "../_components/delete-panel";
import { ImageUploader } from "../_components/image-uploader";
import { ProductForm } from "../_components/product-form";
import { SuggestionsPanel } from "../_components/suggestions-panel";
import { VariantsEditor } from "../_components/variants-editor";

// What staff see in place of the owner's controls: enough to photograph the right piece.
function ProductFacts({ product }: { product: AdminProduct }) {
  return (
    <Card role="region" aria-labelledby="about-heading">
      <CardHeader>
        <CardTitle>
          <h2 id="about-heading">About this product</h2>
        </CardTitle>
        <CardDescription>Only the owner can change these.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 [&>dd]:break-words [&>dt]:text-muted-foreground">
          <dt>Category</dt>
          <dd>{product.category}</dd>
          {product.color ? (
            <>
              <dt>Colour</dt>
              <dd>{product.color}</dd>
            </>
          ) : null}
          <dt>Price</dt>
          <dd>{formatRs(product.pricePkr)}</dd>
          <dt>Sizes</dt>
          <dd>{product.variants.length ? product.variants.map((variant) => `${variant.sizeLabel} (${variant.stockQty} in stock)`).join(", ") : "None yet"}</dd>
        </dl>
      </CardContent>
      {product.status === "active" ? (
        <CardFooter>
          <AnchorButton variant="outline" href={productHref(product.sku)} target="_blank" rel="noopener">
            <ExternalLink data-icon="inline-start" aria-hidden="true" />
            View in store
          </AnchorButton>
        </CardFooter>
      ) : null}
    </Card>
  );
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  // Staff look after the photos; the rest of the product is the owner's.
  const admin = await requireAdmin("photos");
  const owner = admin.role === "owner";
  const { id } = await params;
  const [product, holding] = await Promise.all([getAdminProduct(id), owner ? dropsHoldingProduct(id) : Promise.resolve([])]);
  if (!product) notFound();

  const aiEnabled = getVisionEnvironment().chatKeys.length > 0;
  const blockers = getPublishBlockers({ ...product, imageCount: product.images.length, variantCount: product.variants.length });

  return (
    <PageBody className="mx-auto w-full max-w-5xl">
      <PageHeader
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ProductStatusBadge status={product.status} />
            <span>{product.sku}</span>
          </span>
        }
      />

      {owner ? (
        <Card role="region" aria-labelledby="status-heading">
          <CardHeader>
            <CardTitle>
              <h2 id="status-heading">Visibility</h2>
            </CardTitle>
            {product.status === "active" && holding.length ? (
              <CardDescription>
                Published, but hidden until {holding.length === 1 ? "its drop opens" : "its drops open"}:{" "}
                {holding.map((drop, index) => (
                  <span key={drop.id}>
                    {index ? ", " : null}
                    <Link href={`/admin/landing-pages/${drop.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">{drop.title}</Link>
                    {drop.publishedAt ? ` (opens ${KARACHI_DATE_TIME.format(new Date(drop.publishedAt))})` : " (a draft, no opening time yet)"}
                  </span>
                ))}
                . Until then it isn&apos;t in the store and the bot doesn&apos;t offer it.
              </CardDescription>
            ) : product.status === "active" ? (
              <CardDescription>Live. It&apos;s in the store and the bot can offer it to customers.</CardDescription>
            ) : !blockers.length ? (
              <CardDescription>Ready to publish.</CardDescription>
            ) : null}
          </CardHeader>
          {product.status !== "active" && blockers.length ? (
            <CardContent>
              <ul className="flex flex-col gap-1.5 text-sm">
                {blockers.map((blocker) => (
                  <li key={blocker} className="flex items-start gap-2">
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                    <span>{blocker}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          ) : null}
          <CardFooter className="flex-wrap items-start gap-2">
            {product.status !== "active" ? (
              <ActionButton action={setProductStatus.bind(null, product.id, "active")} label="Publish" pendingLabel="Publishing…" />
            ) : (
              <ActionButton action={setProductStatus.bind(null, product.id, "draft")} label="Move to draft" variant="secondary" />
            )}
            {product.status !== "archived" ? (
              <ActionButton
                action={setProductStatus.bind(null, product.id, "archived")}
                label="Archive"
                variant="danger"
                confirmText="Archive this product? It leaves the store and the bot stops offering it. You can restore it later."
              />
            ) : null}
            {product.status === "active" ? (
              <AnchorButton variant="outline" href={productHref(product.sku)} target="_blank" rel="noopener">
                <ExternalLink data-icon="inline-start" aria-hidden="true" />
                View in store
              </AnchorButton>
            ) : null}
            <ActionButton action={duplicateProduct.bind(null, product.id, "copy")} label="Duplicate" pendingLabel="Copying…" variant="secondary" />
            <ActionButton action={duplicateProduct.bind(null, product.id, "color")} label="Add another colour" pendingLabel="Copying…" variant="secondary" />
          </CardFooter>
        </Card>
      ) : (
        <ProductFacts product={product} />
      )}

      <Card role="region" aria-labelledby="images-heading">
        <CardHeader>
          <CardTitle>
            <h2 id="images-heading">Images</h2>
          </CardTitle>
          {!product.images.length ? <CardDescription>No images yet. The first image is the cover the bot sends.</CardDescription> : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {product.images.length ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {product.images.map((image, index) => (
                <li key={image.id} className="relative flex flex-col overflow-hidden rounded-lg border bg-card">
                  {/* eslint-disable-next-line @next/next/no-img-element -- public Supabase URL */}
                  <img src={image.url} alt={`${product.name} image ${index + 1}`} loading="lazy" className="aspect-square w-full bg-muted object-cover" />
                  {index === 0 ? <Badge className="absolute top-2 left-2">Cover</Badge> : null}
                  <div className="flex flex-wrap items-start justify-end gap-1 border-t p-1">
                    <ActionButton action={moveProductImage.bind(null, product.id, image.id, "up")} variant="icon" ariaLabel="Move image earlier">
                      <ArrowUp />
                    </ActionButton>
                    <ActionButton action={moveProductImage.bind(null, product.id, image.id, "down")} variant="icon" ariaLabel="Move image later">
                      <ArrowDown />
                    </ActionButton>
                    <ActionButton action={deleteProductImage.bind(null, product.id, image.id)} variant="icon" ariaLabel="Delete image" confirmText="Delete this image?">
                      <Trash2 />
                    </ActionButton>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          <ImageUploader productId={product.id} aiEnabled={aiEnabled} />
        </CardContent>
      </Card>

      {owner ? (
        <>
          <SuggestionsPanel productId={product.id} productName={product.name} category={product.category} images={product.images} aiEnabled={aiEnabled} />

          <Card role="region" aria-labelledby="sizes-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="sizes-heading">Sizes and stock</h2>
              </CardTitle>
              <CardDescription>Customers are told a size is available only when stock is above 0. Exact counts are never shared.</CardDescription>
            </CardHeader>
            <CardContent>
              {/* Keyed by the saved values: after a save the editor restarts from the new stock. */}
              <VariantsEditor key={JSON.stringify(product.variants)} action={saveVariants.bind(null, product.id)} variants={product.variants} />
            </CardContent>
          </Card>

          <Card role="region" aria-labelledby="details-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="details-heading">Details</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* Remount on change so uncontrolled inputs never hold stale values (e.g. after AI fill). */}
              <ProductForm key={product.updatedAt} action={updateProduct.bind(null, product.id)} defaults={product} submitLabel="Save details" />
            </CardContent>
          </Card>

          <DeletePanel sku={product.sku} archived={product.status === "archived"} action={deleteProduct.bind(null, product.id)} />
        </>
      ) : null}
    </PageBody>
  );
}
