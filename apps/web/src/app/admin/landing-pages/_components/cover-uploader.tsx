"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_MIME_TYPES, type ProductImageMimeType } from "@/catalog/admin/validation";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { createLandingImageUpload, removeLandingImage, setLandingImage } from "../actions";

// The page's cover photo. Saved as soon as it's chosen, like product photos; the form below saves the rest.
export function CoverUploader({ pageId, imageUrl }: { pageId: string; imageUrl: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ActionState>({});
  const [removing, startRemoving] = useTransition();

  async function upload(file: File): Promise<ActionState> {
    if (!PRODUCT_IMAGE_MIME_TYPES.includes(file.type as ProductImageMimeType)) return { error: `${file.name}: use JPEG, PNG or WebP.` };
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) return { error: `${file.name}: larger than 10 MB.` };
    const grant = await createLandingImageUpload(pageId, file.type, file.size);
    if (!grant.ok) return { error: grant.error };
    // Bytes go browser → Supabase Storage directly.
    const sent = await fetch(grant.signedUrl, {
      method: "PUT",
      headers: { "content-type": file.type, "x-upsert": "false", "cache-control": "max-age=31536000" },
      body: file,
    });
    if (!sent.ok) return { error: `Upload failed (${sent.status}). Try again.` };
    return setLandingImage(pageId, grant.objectPath);
  }

  async function handle(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    setState({});
    try {
      setState(await upload(file));
    } catch {
      setState({ error: "Network error. Try again." });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {imageUrl ? (
        <div className="overflow-hidden rounded-lg border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the stored photo, any size */}
          <img src={imageUrl} alt="Current cover photo" className="max-h-80 w-full object-cover" />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <label
          className={cn(
            "flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
            busy && "cursor-wait bg-muted/50",
          )}
        >
          {busy ? <Spinner aria-hidden className="size-5 shrink-0" /> : <ImagePlus className="size-5 shrink-0" aria-hidden="true" />}
          <span>{busy ? "Uploading…" : imageUrl ? "Replace cover photo" : "Add a cover photo (JPEG, PNG, WebP · up to 10 MB)"}</span>
          <input ref={inputRef} type="file" className="sr-only" accept={PRODUCT_IMAGE_MIME_TYPES.join(",")} disabled={busy} onChange={(event) => void handle(event.target.files)} />
        </label>
        {imageUrl ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy || removing}
            onClick={() =>
              startRemoving(async () => {
                setState(await removeLandingImage(pageId));
                router.refresh();
              })
            }
          >
            {removing ? <Spinner aria-hidden data-icon="inline-start" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}
            Remove
          </Button>
        ) : null}
      </div>
      <FormStatus state={state} />
    </div>
  );
}
