"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PRODUCT_IMAGE_MIME_TYPES } from "@/catalog/admin/validation";
import { FormStatus } from "@/components/admin/form-status";
import { buttonVariants } from "@/components/ui/button";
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "relative has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
            status.kind === "busy" && "cursor-wait hover:bg-secondary",
          )}
        >
          {status.kind === "busy" ? <Spinner aria-hidden /> : null}
          {status.kind === "busy" ? status.text : "Add images"}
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
        <span className="text-sm text-muted-foreground">JPEG, PNG or WebP. They are made smaller for you.</span>
      </div>
      <FormStatus state={status.kind === "error" ? { error: status.text } : status.kind === "ok" ? { message: status.text } : {}} />
    </div>
  );
}
