"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { IMPORT_MAX_BYTES, assignPhotos, type ImportFill, type RowPreview } from "@/catalog/admin/import-plan";
import { PRODUCT_IMAGE_MIME_TYPES } from "@/catalog/admin/validation";
import { FormStatus } from "@/components/admin/form-status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { bulkUpdateProducts } from "../products/bulk-actions";
import { uploadProductImage } from "../products/_components/upload-image";
import { importRows, previewImport, readImportPhoto, type ImportedRow } from "./actions";

type Options = { updateExisting: boolean; replaceStock: boolean };
type Preview = { rows: RowPreview[]; ignoredColumns: string[] };
type Report = { rows: ImportedRow[]; notes: string[]; summary: string; stopped: boolean };

const KIND_LABELS = { new: "New", update: "Update", unchanged: "No change", skipped: "Skipped", error: "Error" } as const;
const OUTCOME_LABELS = { created: "Created", updated: "Updated", unchanged: "No change", skipped: "Skipped", error: "Error" } as const;
type BadgeVariant = "default" | "secondary" | "destructive" | "outline";
const KIND_VARIANTS: Record<keyof typeof KIND_LABELS, BadgeVariant> = { new: "default", update: "secondary", unchanged: "outline", skipped: "outline", error: "destructive" };
const OUTCOME_VARIANTS: Record<keyof typeof OUTCOME_LABELS, BadgeVariant> = { created: "default", updated: "secondary", unchanged: "outline", skipped: "outline", error: "destructive" };
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function sheetForm(text: string, options: Options): FormData {
  const form = new FormData();
  form.set("text", text);
  form.set("options", JSON.stringify(options));
  return form;
}

// A smaller JPEG for the AI to read: phone photos are far larger than a server action takes.
async function shrink(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

export function ImportWizard({ aiEnabled }: { aiEnabled: boolean }) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [options, setOptions] = useState<Options>({ updateExisting: true, replaceStock: false });
  const [publish, setPublish] = useState(false);
  const [useAi, setUseAi] = useState(aiEnabled);
  const [addPhotos, setAddPhotos] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "preview" | "import">("");
  const [progress, setProgressState] = useState<{ text: string; value: number | null }>({ text: "", value: null });
  const [confirmReplace, setConfirmReplace] = useState(false);
  // The line under the buttons, and how far along the bar is (none while publishing).
  const setProgress = (text: string, done?: number, total?: number) =>
    setProgressState({ text, value: done !== undefined && total ? Math.min(100, Math.round((done / total) * 100)) : null });
  const [report, setReport] = useState<Report | null>(null);
  const stop = useRef(false);
  const reportHeading = useRef<HTMLHeadingElement>(null);

  const photoNames = useMemo(() => photos.map((photo) => photo.name), [photos]);
  const matched = useMemo(() => assignPhotos(preview?.rows.map((row) => row.code) ?? [], photoNames), [preview, photoNames]);
  const photosOf = (code: string): File[] => (matched.byCode.get(code) ?? []).flatMap((name) => photos.find((photo) => photo.name === name) ?? []);

  // A new row without a name or category is only made if a photo can fill it in.
  const missing = (row: RowPreview) => row.blank.filter((field) => field !== "colour");
  const willRead = (row: RowPreview) => useAi && row.kind === "new" && row.blank.length > 0 && matched.byCode.has(row.code);
  const kindOf = (row: RowPreview): RowPreview["kind"] => (row.kind === "new" && missing(row).length > 0 && !willRead(row) ? "error" : row.kind);
  const counts = (preview?.rows ?? []).reduce<Record<string, number>>((sum, row) => ({ ...sum, [kindOf(row)]: (sum[kindOf(row)] ?? 0) + 1 }), {});
  const takesPhotos = (row: { hasPhotos: boolean }) => addPhotos || !row.hasPhotos;
  const photoRows = (preview?.rows ?? []).filter((row) => kindOf(row) !== "error" && kindOf(row) !== "skipped" && matched.byCode.has(row.code) && takesPhotos(row)).length;
  const toDo = (counts.new ?? 0) + (counts.update ?? 0) + photoRows + (publish ? (counts.unchanged ?? 0) : 0);

  // Leaving halfway would drop the photos still to upload.
  useEffect(() => {
    if (busy !== "import") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  useEffect(() => {
    if (report) reportHeading.current?.focus();
  }, [report]);

  function changeText(next: string, name = "") {
    setText(next);
    setFileName(name);
    setPreview(null);
    setReport(null);
    setError("");
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) return setError("The file is larger than 1 MB. Split it in two.");
    if (/\.(?:xlsx?|ods|numbers)$/i.test(file.name)) return setError("That's a spreadsheet file. Use Save As (or Download) and choose CSV, then pick that file.");
    const content = await file.text();
    changeText(content, file.name);
    await runPreview(content, options);
  }

  async function runPreview(sheet: string, next: Options) {
    setBusy("preview");
    setError("");
    setReport(null);
    try {
      const result = await previewImport(sheetForm(sheet, next));
      if (result.ok) setPreview({ rows: result.rows, ignoredColumns: result.ignoredColumns });
      else {
        setPreview(null);
        setError(result.error);
      }
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy("");
  }

  function changeOptions(next: Options) {
    setOptions(next);
    // What each row would do depends on them.
    if (preview) void runPreview(text, next);
  }

  async function readPhotos(rows: RowPreview[], notes: string[]): Promise<Record<string, ImportFill>> {
    const fills: Record<string, ImportFill> = {};
    const toRead = rows.filter(willRead);
    let failures = 0;
    for (const [index, row] of toRead.entries()) {
      if (stop.current) break;
      setProgress(`Reading photos with AI: ${index + 1} of ${toRead.length}…`, index, toRead.length);
      const photo = photosOf(row.code)[0];
      const small = photo ? await shrink(photo) : null;
      const form = new FormData();
      if (small) form.set("photo", new File([small], "photo.jpg", { type: "image/jpeg" }));
      const reading = small ? await readImportPhoto(form).catch(() => null) : null;
      if (reading?.ok) {
        fills[row.code] = reading.fill;
        failures = 0;
        continue;
      }
      notes.push(`${row.code}: ${reading ? reading.error : "the photo could not be read."}`);
      failures += 1;
      // Keys that are rate-limited or refused would fail for every other photo too.
      if (failures >= 3 && index + 1 < toRead.length) {
        notes.push(`Stopped reading photos after 3 failures in a row; ${plural(toRead.length - index - 1, "photo")} not read.`);
        break;
      }
    }
    return fills;
  }

  async function runImport() {
    if (!preview || busy) return;
    stop.current = false;
    setBusy("import");
    setError("");
    setReport(null);
    const notes: string[] = [];
    const rows: ImportedRow[] = [];
    let failure = "";

    try {
      const fills = useAi ? await readPhotos(preview.rows, notes) : {};

      for (let offset: number | null = 0; offset !== null && !stop.current; ) {
        setProgress(`Saving products: ${offset} of ${preview.rows.length}…`, offset, preview.rows.length);
        const form = sheetForm(text, options);
        // Only the readings for rows this request can reach: all of them with a full sheet would be too large.
        const near = preview.rows.slice(offset, offset + 50).flatMap((row) => (fills[row.code] ? [[row.code, fills[row.code]] as const] : []));
        form.set("fills", JSON.stringify(Object.fromEntries(near)));
        form.set("offset", String(offset));
        const result = await importRows(form);
        if (!result.ok) {
          failure = result.error;
          break;
        }
        rows.push(...result.rows);
        offset = result.next;
      }

      const saved = rows.filter((row) => row.productId && row.outcome !== "error" && row.outcome !== "skipped");
      const uploads = saved.filter(takesPhotos).flatMap((row) => photosOf(row.code).map((file) => ({ row, file })));
      for (const [index, { row, file }] of uploads.entries()) {
        if (stop.current) break;
        setProgress(`Uploading photos: ${index + 1} of ${uploads.length}…`, index, uploads.length);
        const uploaded = await uploadProductImage(row.productId!, file).catch(() => ({ ok: false as const, error: `${file.name}: network error.` }));
        if (!uploaded.ok) notes.push(uploaded.error);
      }
      const alreadyHad = saved.filter((row) => !takesPhotos(row) && matched.byCode.has(row.code)).length;
      if (alreadyHad) notes.push(`${plural(alreadyHad, "product")} already had photos, so none were added.`);

      // Archived products were put away on purpose; live ones are live already.
      const drafts = saved.filter((row) => row.draft).map((row) => row.productId!);
      if (publish && drafts.length && !stop.current) {
        setProgress("Publishing…");
        const result = await bulkUpdateProducts({ action: "publish", ids: drafts });
        notes.push(...[result.error ?? result.message ?? "", ...(result.details ?? [])].filter(Boolean));
      }
    } catch {
      failure = "The connection was lost. Import again: products already saved are found by their code.";
    }

    const count = (outcome: ImportedRow["outcome"]) => rows.filter((row) => row.outcome === outcome).length;
    const summary = [
      `${count("created")} created`,
      `${count("updated")} updated`,
      `${count("unchanged")} unchanged`,
      ...(count("skipped") ? [`${count("skipped")} skipped`] : []),
      plural(count("error"), "error"),
    ].join(", ");
    setReport({ rows, notes, summary: `${summary}.`, stopped: stop.current });
    setError(failure);
    setPreview(null);
    setProgress("");
    setBusy("");
  }

  return (
    <div className="flex flex-col gap-6">
      <Card role="region" aria-labelledby="sheet-heading">
        <CardHeader>
          <CardTitle><h2 id="sheet-heading">1. Products</h2></CardTitle>
          <CardDescription className="break-words">
            Use the template, an export, or your own sheet with at least code, price and sizes columns. Or paste one product per line, the way
            you write it on WhatsApp: <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">K12 | 3500 | S2 M3 L1 | lawn, 3 piece</code>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="import-file">CSV or text file</FieldLabel>
              <Input id="import-file" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" disabled={Boolean(busy)} onChange={(event) => {
                void chooseFile(event.target.files?.[0]);
                // The same file can be picked again after it's been edited.
                event.target.value = "";
              }} />
            </Field>
            <Field>
              <FieldLabel htmlFor="import-text">{fileName ? `From ${fileName}` : "Or paste here"}</FieldLabel>
              <Textarea
                id="import-text"
                value={text}
                onChange={(event) => changeText(event.target.value)}
                rows={7}
                disabled={Boolean(busy)}
                spellCheck={false}
                className="max-h-96 font-mono text-xs md:text-xs"
                placeholder={"code,price,sizes,name,category\nK12,3500,S2 M3 L1,Maroon Lawn Suit,lawn suit"}
              />
              <FieldDescription>
                Up to 500 products and 1 MB. Blank cells change nothing. For was_price and colour_group, write none to remove what a product has.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="options-heading">
        <CardHeader>
          <CardTitle><h2 id="options-heading">2. Options</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <FieldSet disabled={Boolean(busy)}>
              <FieldLegend className="sr-only">Import options</FieldLegend>
              <FieldGroup className="gap-3">
                <Field orientation="horizontal">
                  <Checkbox id="opt-update" checked={options.updateExisting} disabled={Boolean(busy)} onCheckedChange={(checked) => changeOptions({ ...options, updateExisting: checked })} />
                  <FieldLabel htmlFor="opt-update" className="font-normal">Update existing products</FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <Checkbox id="opt-replace" checked={options.replaceStock} disabled={Boolean(busy)} onCheckedChange={(checked) => changeOptions({ ...options, replaceStock: checked })} />
                  <FieldLabel htmlFor="opt-replace" className="font-normal">Replace stock counts of sizes already in the shop</FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <Checkbox id="opt-publish" checked={publish} disabled={Boolean(busy)} onCheckedChange={(checked) => setPublish(checked)} />
                  <FieldLabel htmlFor="opt-publish" className="font-normal">Publish rows that are complete (name, category, price, size and photo)</FieldLabel>
                </Field>
                <Field orientation="horizontal" data-disabled={!aiEnabled || undefined}>
                  <Checkbox id="opt-ai" checked={useAi} disabled={!aiEnabled || Boolean(busy)} onCheckedChange={(checked) => setUseAi(checked)} />
                  <FieldLabel htmlFor="opt-ai" className="font-normal">
                    Fill missing name, category and colour from the photo with AI{aiEnabled ? "" : " (needs GEMINI_API_KEY)"}
                  </FieldLabel>
                </Field>
              </FieldGroup>
            </FieldSet>
            <Field>
              <FieldLabel htmlFor="import-photos">Product photos (optional), named by code such as K12-1.jpg</FieldLabel>
              <Input id="import-photos" type="file" multiple accept={PRODUCT_IMAGE_MIME_TYPES.join(",")} disabled={Boolean(busy)} onChange={(event) => setPhotos([...(event.target.files ?? [])])} />
            </Field>
            {photos.length ? (
              <>
                <Field orientation="horizontal">
                  <Checkbox id="opt-add-photos" checked={addPhotos} disabled={Boolean(busy)} onCheckedChange={(checked) => setAddPhotos(checked)} />
                  <FieldLabel htmlFor="opt-add-photos" className="font-normal">Also add to products that already have photos</FieldLabel>
                </Field>
                {preview ? (
                  <p className="text-sm text-muted-foreground" role="status">
                    {photos.length - matched.unmatched.length} of {plural(photos.length, "photo")} matched to a code.
                    {matched.unmatched.length ? ` Not matched: ${matched.unmatched.slice(0, 5).join(", ")}${matched.unmatched.length > 5 ? ` and ${matched.unmatched.length - 5} more` : ""}.` : ""}
                  </p>
                ) : null}
              </>
            ) : null}
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="button" variant="outline" disabled={Boolean(busy) || !text.trim()} onClick={() => void runPreview(text, options)}>
            {busy === "preview" ? <><Spinner aria-hidden="true" /> Checking…</> : "Preview"}
          </Button>
        </CardFooter>
      </Card>

      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {error ? <FormStatus state={{ error }} /> : null}
        {progress.text ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner aria-hidden="true" /> {progress.text}</p> : null}
      </div>
      {busy === "import" && progress.value !== null ? <Progress value={progress.value} aria-label="Import progress" /> : null}

      {preview ? (
        <Card role="region" aria-labelledby="preview-heading">
          <CardHeader>
            <CardTitle><h2 id="preview-heading">3. Preview</h2></CardTitle>
            <CardDescription role="status">
              {counts.new ?? 0} new, {counts.update ?? 0} to update, {counts.unchanged ?? 0} unchanged{counts.skipped ? `, ${counts.skipped} skipped (updating is off)` : ""}, {plural(counts.error ?? 0, "error")}.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {preview.ignoredColumns.length ? <p className="text-sm text-muted-foreground">Columns not used: {preview.ignoredColumns.join(", ")}.</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" disabled={Boolean(busy) || toDo === 0} onClick={() => (options.replaceStock ? setConfirmReplace(true) : void runImport())}>
                {busy === "import" ? <><Spinner aria-hidden="true" /> Importing…</> : "Import"}
              </Button>
              {busy === "import" ? <Button type="button" variant="outline" onClick={() => (stop.current = true)}>Stop</Button> : null}
              {toDo === 0 ? <span className="text-sm text-muted-foreground">Nothing to import.</span> : null}
            </div>
            <div className="rounded-lg border">
              <Table aria-label="What each row will do">
                <TableHeader>
                  <TableRow>
                    <TableHead>Line</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.map((row) => {
                    const kind = kindOf(row);
                    const rowPhotos = matched.byCode.get(row.code)?.length ?? 0;
                    return (
                      <TableRow key={row.line}>
                        <TableCell className="align-top text-muted-foreground tabular-nums">{row.line}</TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-col">
                            <strong className="font-medium">{row.sku || "no code"}</strong>
                            {row.name ? <span className="max-w-48 truncate text-xs text-muted-foreground">{row.name}</span> : null}
                          </div>
                        </TableCell>
                        <TableCell className="align-top"><Badge variant={KIND_VARIANTS[kind]}>{KIND_LABELS[kind]}</Badge></TableCell>
                        <TableCell className="min-w-64 align-top whitespace-normal">
                          <div className="flex flex-col gap-0.5">
                            {row.error ? <span className="text-destructive">{row.error}</span> : null}
                            {row.kind === "new" ? <span>{[row.price, row.sizes || "no sizes"].join(" · ")}</span> : null}
                            {row.kind === "new" && kind === "error" ? <span className="text-destructive">Needs a {missing(row).join(" and a ")}{aiEnabled ? ", or a photo with AI filling on" : ""}.</span> : null}
                            {willRead(row) ? <span>AI will fill {row.blank.join(", ")} from the photo.</span> : null}
                            {row.changes.map((change) => <span key={change.label}>{change.label}: <s className="text-muted-foreground">{change.from}</s> → {change.to}</span>)}
                            {rowPhotos && kind !== "error" && kind !== "skipped" ? <span className="text-muted-foreground">{takesPhotos(row) ? plural(rowPhotos, "photo") : `${plural(rowPhotos, "photo")} not added (it has photos)`}</span> : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {report ? (
        <Card role="region" aria-labelledby="report-heading">
          <CardHeader>
            <CardTitle><h2 id="report-heading" ref={reportHeading} tabIndex={-1} className="outline-none">{report.stopped ? "Import stopped" : "Import finished"}</h2></CardTitle>
            <CardDescription role="status">{report.summary}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {report.notes.length ? <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">{report.notes.map((note, index) => <li key={index}>{note}</li>)}</ul> : null}
            <div className="rounded-lg border">
              <Table aria-label="Result of each row">
                <TableHeader>
                  <TableRow>
                    <TableHead>Line</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.rows.map((row) => (
                    <TableRow key={row.line}>
                      <TableCell className="align-top text-muted-foreground tabular-nums">{row.line}</TableCell>
                      <TableCell className="align-top">
                        {row.productId ? <Link className="font-medium underline-offset-4 hover:underline" href={`/admin/products/${row.productId}`} prefetch={false}>{row.sku}</Link> : <strong className="font-medium">{row.sku || "no code"}</strong>}
                      </TableCell>
                      <TableCell className="align-top"><Badge variant={OUTCOME_VARIANTS[row.outcome]}>{OUTCOME_LABELS[row.outcome]}</Badge></TableCell>
                      <TableCell className="min-w-64 align-top whitespace-normal">{row.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <AlertDialog open={confirmReplace} onOpenChange={setConfirmReplace}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace stock counts?</AlertDialogTitle>
            <AlertDialogDescription>Sizes already in the shop are set to the sheet&apos;s numbers, whatever was sold meanwhile.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReplace(false);
                void runImport();
              }}
            >
              Replace and import
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
