import type { AdminProductImage } from "@/catalog/admin/queries";
import { Section } from "@/components/admin/section";
import { analyzeProductImage, applyImageSuggestion } from "../ai-actions";
import { ActionButton } from "./action-button";

export function SuggestionsPanel({
  productId,
  productName,
  category,
  images,
  aiEnabled,
}: {
  productId: string;
  productName: string;
  category: string;
  images: AdminProductImage[];
  aiEnabled: boolean;
}) {
  return (
    <Section
      title="Suggestions from the photo"
      description="Gemini looks at each photo and suggests colour, material, tags and a description. Filling only touches empty fields and never sets price, sizes or stock."
    >
      {!aiEnabled ? <p className="text-sm">Off. Set GEMINI_API_KEY on the server to turn this on.</p> : null}
      {images.length === 0 ? <p className="text-sm">Upload an image to get suggestions.</p> : null}
      {images.length ? (
        <ul className="flex flex-col gap-6">
          {images.map((image, index) => {
            const suggestion = image.suggestion;
            return (
              <li key={image.id} className="flex flex-col gap-4 sm:flex-row">
                {/* eslint-disable-next-line @next/next/no-img-element -- public Supabase URL */}
                <img src={image.url} alt={`${productName} image ${index + 1}`} loading="lazy" className="aspect-4/5 w-24 shrink-0 bg-muted object-cover" />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  {suggestion && suggestion.isProduct ? (
                    <div className="flex flex-col gap-2">
                      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                        <dt className="text-muted-foreground">Category</dt>
                        <dd className="break-words">
                          {suggestion.category ?? "—"}
                          {suggestion.category && suggestion.category !== category ? <span className="text-muted-foreground"> (yours: {category})</span> : null}
                        </dd>
                        <dt className="text-muted-foreground">Colour</dt>
                        <dd className="break-words">{suggestion.color ?? "—"}</dd>
                        <dt className="text-muted-foreground">Material</dt>
                        <dd className="break-words">{suggestion.material ?? "—"}</dd>
                        <dt className="text-muted-foreground">Tags</dt>
                        <dd className="break-words">{suggestion.styleTags.join(", ") || "—"}</dd>
                        <dt className="text-muted-foreground">Description</dt>
                        <dd className="break-words">{suggestion.description ?? "—"}</dd>
                      </dl>
                      <p className="text-xs text-muted-foreground">
                        AI suggested · {Math.round(suggestion.confidence * 100)}% confident · {suggestion.model}
                      </p>
                    </div>
                  ) : suggestion ? (
                    <p className="text-sm text-muted-foreground">This photo doesn&apos;t look like a product.</p>
                  ) : image.aiStatus === "failed" ? (
                    <p className="text-sm text-destructive">Last analysis failed.</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">Not analysed yet.</p>
                  )}
                  <div className="flex flex-wrap items-start gap-2">
                    {suggestion?.isProduct ? (
                      <ActionButton action={applyImageSuggestion.bind(null, productId, image.id)} label="Fill empty fields" pendingLabel="Filling…" variant="secondary" />
                    ) : null}
                    {aiEnabled ? (
                      <ActionButton
                        action={analyzeProductImage.bind(null, productId, image.id)}
                        label={suggestion || image.aiStatus === "failed" ? "Analyse again" : "Analyse"}
                        pendingLabel="Analysing…"
                        variant="secondary"
                      />
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Section>
  );
}
