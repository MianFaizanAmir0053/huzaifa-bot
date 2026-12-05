import { ChevronDown, Sparkles } from "lucide-react";
import { searchIndexStatus } from "@/catalog/embeddings";
import { photoIndexStatus } from "@/catalog/image-embeddings";
import { getVisionEnvironment } from "@/config/env";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { rebuildSearchIndex } from "../actions";
import { ActionButton } from "./action-button";

// One line about meaning search, opened for the details. Service role after the page's requireAdmin: only counts and
// hashes are read.
export async function SearchIndexPanel() {
  const service = createSupabaseServiceClient();
  const [index, photos] = await Promise.all([
    searchIndexStatus(service).catch(() => null),
    photoIndexStatus(service, getVisionEnvironment().imageEmbeddingModel).catch(() => null),
  ]);
  if (!index || index.total === 0) return null;
  const behind = index.available && (index.indexed < index.total || Boolean(photos?.available && photos.indexed < photos.total));
  const photoCount = photos?.available && photos.total ? `, ${photos.indexed} of ${photos.total} photos` : "";

  return (
    <details className="group rounded-lg border bg-card text-sm text-muted-foreground">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <Sparkles className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          Meaning search: {!index.available ? "off" : behind ? `${index.indexed} of ${index.total} products${photoCount}` : "up to date"}
        </span>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col items-start gap-2 border-t px-3 py-3">
        {index.available ? (
          <>
            <p>
              {index.indexed} of {index.total} live products can be found by meaning, so words like &quot;chadar&quot; or &quot;burqa&quot; find
              the right item even if they aren&apos;t in its name. Products update on their own when you edit them.
            </p>
            {photos ? (
              <p>
                {!photos.available
                  ? "Photo matching is off until the database migration 202610060002_product_image_embeddings.sql is applied in Supabase."
                  : photos.total
                    ? `${photos.indexed} of ${photos.total} product photos can be matched when a customer sends a picture, such as a screenshot of your post. New photos are added on their own.`
                    : "Photo matching starts on its own once live products have photos."}
              </p>
            ) : null}
            {behind ? <ActionButton action={rebuildSearchIndex} label="Update search index" pendingLabel="Updating… (up to a minute)" variant="secondary" /> : null}
          </>
        ) : (
          <p>Off until the database migration 202609290004_product_embeddings.sql is applied in Supabase.</p>
        )}
      </div>
    </details>
  );
}
