"use client";

import { ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PRODUCT_IMAGE_MIME_TYPES } from "@/catalog/admin/validation";
import { FormStatus } from "@/components/admin/form-status";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { analyzeProductImage } from "../ai-actions";
import { uploadProductImage } from "./upload-image";

export function ImageUploader({ productId, aiEnabled }: { productId: string; aiEnabled: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error" | "ok"; text?: string }>({ kind: "idle" });

  async function uploadOne(file: File): Promise<string | null> {
    const uploaded = await uploadProductImage(productId, file);
    if (!uploaded.ok) return uploaded.error;

    if (aiEnabled) {
      setStatus({ kind: "busy", text: `Analysing ${file.name}…` });
      const analysis = await analyzeProductImage(productId, uploaded.imageId);
      if (analysis.error) return `${file.name} uploaded, but ${analysis.error}`;
    }
    return null;
  }

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].slice(0, 10);
    setStatus({ kind: "busy", text: `Uploading ${list.length} image${list.length > 1 ? "s" : ""}…` });

    const errors: string[] = [];
    for (const file of list) {
      try {
        const error = await uploadOne(file);
        if (error) errors.push(error);
      } catch {
        errors.push(`${file.name}: network error.`);
      }
    }

    if (inputRef.current) inputRef.current.value = "";
    setStatus(errors.length ? { kind: "error", text: errors.join(" ") } : { kind: "ok", text: "Images added." });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        className={cn(
          "flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
          status.kind === "busy" && "cursor-wait bg-muted/50",
        )}
      >
        {status.kind === "busy" ? <Spinner aria-hidden className="size-5 shrink-0" /> : <ImagePlus className="size-5 shrink-0" aria-hidden="true" />}
        <span>{status.kind === "busy" ? status.text : "Add images (JPEG, PNG, WebP · up to 10 MB each)"}</span>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={PRODUCT_IMAGE_MIME_TYPES.join(",")}
          multiple
          disabled={status.kind === "busy"}
          onChange={(event) => void handleFiles(event.target.files)}
        />
      </label>
      <FormStatus state={status.kind === "error" ? { error: status.text } : status.kind === "ok" ? { message: status.text } : {}} />
    </div>
  );
}
