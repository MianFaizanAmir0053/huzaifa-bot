"use server";

import { z } from "zod";
import { requireAdmin } from "@/auth/admin";
import { afterCatalogChange } from "@/catalog/admin/catalog-data";
import { describeGeminiFailure } from "@/catalog/admin/gemini-failure";
import { IMPORT_MAX_BYTES, ImportFillSchema, ImportOptionsSchema, parseImportText, planImport, toPreview, type ImportFill, type RowPreview } from "@/catalog/admin/import-plan";
import { loadImportTargets, saveImportRow } from "@/catalog/admin/import-store";
import { PRODUCT_IMAGE_MIME_TYPES, type ProductImageMimeType } from "@/catalog/admin/validation";
import { suggestFromProductImage } from "@/catalog/image-suggestions";
import { getVisionEnvironment } from "@/config/env";

// Rows saved per request: a few seconds' work, so a long sheet shows progress and never meets a time limit.
const ROWS_PER_REQUEST = 20;
// The browser shrinks photos before sending them to be read; a server action takes 1 MB in all.
const PHOTO_MAX_BYTES = 900_000;

// The sheet travels in a form (as it is, not escaped as JSON, so 1 MB of text stays 1 MB) with the rest as JSON.
const SheetText = z.string().refine((text) => Buffer.byteLength(text) <= IMPORT_MAX_BYTES, "The sheet is larger than 1 MB. Split it in two.");
const json = (value: FormDataEntryValue | null): unknown => {
  try {
    return JSON.parse(String(value ?? "{}"));
  } catch {
    return null;
  }
};

const PreviewSchema = z.object({ text: SheetText, options: ImportOptionsSchema });
const ImportSchema = PreviewSchema.extend({
  fills: z.record(z.string().max(64), ImportFillSchema).refine((fills) => Object.keys(fills).length <= 500, "Too many rows."),
  offset: z.number().int().min(0).max(500),
});

export type PreviewResult = { ok: true; rows: RowPreview[]; ignoredColumns: string[] } | { ok: false; error: string };

export async function previewImport(formData: FormData): Promise<PreviewResult> {
  await requireAdmin();
  const parsed = PreviewSchema.safeParse({ text: formData.get("text"), options: json(formData.get("options")) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the sheet." };
  let sheet: ReturnType<typeof parseImportText>;
  try {
    sheet = parseImportText(parsed.data.text);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The sheet could not be read." };
  }
  try {
    const { findId, existing } = await loadImportTargets(sheet.rows);
    const plans = planImport(sheet.rows, findId, existing, parsed.data.options);
    return { ok: true, rows: plans.map((plan, index) => toPreview(plan, sheet.rows[index]!)), ignoredColumns: sheet.ignoredColumns };
  } catch (error) {
    console.error("Import preview failed", error instanceof Error ? error.message : error);
    return { ok: false, error: "Could not compare the sheet with the shop. Try again." };
  }
}

export type ImportedRow = {
  line: number;
  sku: string;
  // The code as the sheet has it: what photos are matched by.
  code: string;
  outcome: "created" | "updated" | "unchanged" | "skipped" | "error";
  message: string;
  productId: string | null;
  // Drafts are published at the end, when their photos are there too.
  draft: boolean;
  hasPhotos: boolean;
};
export type ImportResult = { ok: true; rows: ImportedRow[]; next: number | null } | { ok: false; error: string };

// Saves the rows from `offset` on, a few per call. The sheet is read again each time: nothing the preview said is
// trusted, and a row that fails doesn't stop the others.
export async function importRows(formData: FormData): Promise<ImportResult> {
  await requireAdmin();
  const parsed = ImportSchema.safeParse({
    text: formData.get("text"),
    options: json(formData.get("options")),
    fills: json(formData.get("fills")),
    offset: Number(formData.get("offset")),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the sheet." };
  const { text, options, fills, offset } = parsed.data;

  try {
    const sheet = parseImportText(text);
    const { findId, existing } = await loadImportTargets(sheet.rows, offset, ROWS_PER_REQUEST);
    const plans = planImport(sheet.rows, findId, existing, options, fills).slice(offset, offset + ROWS_PER_REQUEST);
    const rows: ImportedRow[] = [];
    for (const [index, plan] of plans.entries()) {
      const source = sheet.rows[offset + index]!;
      const row: ImportedRow = {
        line: plan.line,
        sku: plan.sku,
        code: source.ok ? source.row.sku : plan.sku,
        outcome: "error",
        message: plan.error ?? "",
        productId: plan.existing?.id ?? null,
        draft: plan.existing ? plan.existing.status === "draft" : true,
        hasPhotos: Boolean(plan.existing?.imageCount),
      };
      rows.push(row);
      if (plan.kind === "error") continue;
      if (plan.kind === "skipped" || plan.kind === "unchanged") {
        row.outcome = plan.kind;
        row.message = plan.kind === "skipped" ? "Already in the shop; updating is off." : "";
        continue;
      }
      if (!plan.product) {
        row.message = `needs a ${plan.blank.filter((field) => field !== "colour").join(" and a ")} (or a photo the AI can read)`;
        continue;
      }
      try {
        const saved = await saveImportRow(plan, options);
        row.productId = saved.productId;
        row.outcome = saved.error ? "error" : plan.kind === "new" ? "created" : "updated";
        row.message = saved.error ?? plan.changes.map((change) => change.label).join(", ");
      } catch (error) {
        console.error("Import row failed", { sku: plan.sku, message: error instanceof Error ? error.message : String(error) });
        row.message = "could not be saved. Try again.";
      }
    }
    const touched = rows.flatMap((row) => (row.productId && row.outcome !== "unchanged" && row.outcome !== "skipped" ? [row.productId] : []));
    if (touched.length) afterCatalogChange(touched);
    return { ok: true, rows, next: offset + ROWS_PER_REQUEST < sheet.rows.length ? offset + ROWS_PER_REQUEST : null };
  } catch (error) {
    console.error("Import failed", error instanceof Error ? error.message : error);
    return { ok: false, error: "Could not import these rows. Try again: products already saved are found by their code." };
  }
}

export type PhotoReading = { ok: true; fill: ImportFill } | { ok: false; error: string };

// Reads one photo (shrunk in the browser) to fill what a new row leaves blank. Nothing is saved here.
export async function readImportPhoto(formData: FormData): Promise<PhotoReading> {
  await requireAdmin();
  const photo = formData.get("photo");
  if (!(photo instanceof File) || !PRODUCT_IMAGE_MIME_TYPES.includes(photo.type as ProductImageMimeType) || photo.size === 0 || photo.size > PHOTO_MAX_BYTES) {
    return { ok: false, error: "That photo can't be read." };
  }
  const { chatKeys, chatBaseUrl, proModel, fastModel, fallbackModels } = getVisionEnvironment();
  if (!chatKeys.length) return { ok: false, error: "AI filling is off. Set AI_API_KEY (or GEMINI_API_KEY) in the server environment." };
  try {
    const bytes = Buffer.from(await photo.arrayBuffer());
    const { suggestion } = await suggestFromProductImage({ apiKey: chatKeys, baseUrl: chatBaseUrl, model: proModel, fallbackModels: [...fallbackModels, fastModel], imageBase64: bytes.toString("base64"), mimeType: photo.type });
    if (!suggestion.isProduct) return { ok: false, error: "The photo doesn't look like a product." };
    const { name, category, color, material, description, styleTags } = suggestion;
    return { ok: true, fill: { name, category, color, material, description, styleTags } };
  } catch (failure) {
    console.error("Import photo reading failed", failure instanceof Error ? failure.message : failure);
    return { ok: false, error: describeGeminiFailure(failure) };
  }
}
