"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { IMPORT_MAX_BYTES, assignPhotos, type ImportFill, type RowPreview } from "@/catalog/admin/import-plan";
import { PRODUCT_IMAGE_MIME_TYPES } from "@/catalog/admin/validation";
import { bulkUpdateProducts } from "../products/bulk-actions";
import { uploadProductImage } from "../products/_components/upload-image";
import { importRows, previewImport, readImportPhoto, type ImportedRow } from "./actions";

type Options = { updateExisting: boolean; replaceStock: boolean };
type Preview = { rows: RowPreview[]; ignoredColumns: string[] };
type Report = { rows: ImportedRow[]; notes: string[]; summary: string; stopped: boolean };

const KIND_LABELS = { new: "New", update: "Update", unchanged: "No change", skipped: "Skipped", error: "Error" } as const;
const OUTCOME_LABELS = { created: "Created", updated: "Updated", unchanged: "No change", skipped: "Skipped", error: "Error" } as const;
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
  const [progress, setProgress] = useState("");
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
      setProgress(`Reading photos with AI: ${index + 1} of ${toRead.length}…`);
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
    if (options.replaceStock && !window.confirm("Replace stock counts? Sizes already in the shop are set to the sheet's numbers, whatever was sold meanwhile.")) return;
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
        setProgress(`Saving products: ${offset} of ${preview.rows.length}…`);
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
        setProgress(`Uploading photos: ${index + 1} of ${uploads.length}…`);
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
    <div className="import-wizard">
      <section className="panel" aria-labelledby="sheet-heading">
        <h2 id="sheet-heading">1. Products</h2>
        <p className="muted">
          Use the template, an export, or your own sheet with at least code, price and sizes columns. Or paste one product per line, the way
          you write it on WhatsApp: <code>K12 | 3500 | S2 M3 L1 | lawn, 3 piece</code>
        </p>
        <div className="import-source">
          <label>
            CSV or text file
            <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" disabled={Boolean(busy)} onChange={(event) => {
              void chooseFile(event.target.files?.[0]);
              // The same file can be picked again after it's been edited.
              event.target.value = "";
            }} />
          </label>
          <label>
            {fileName ? `From ${fileName}` : "Or paste here"}
            <textarea
              value={text}
              onChange={(event) => changeText(event.target.value)}
              rows={7}
              disabled={Boolean(busy)}
              spellCheck={false}
              placeholder={"code,price,sizes,name,category\nK12,3500,S2 M3 L1,Maroon Lawn Suit,lawn suit"}
            />
          </label>
        </div>
        <p className="muted small">
          Up to 500 products and 1 MB. Blank cells change nothing. For was_price and colour_group, write none to remove what a product has.
        </p>
      </section>

      <section className="panel" aria-labelledby="options-heading">
        <h2 id="options-heading">2. Options</h2>
        <fieldset className="import-options" disabled={Boolean(busy)}>
          <legend className="sr-only">Import options</legend>
          <label className="check">
            <input type="checkbox" checked={options.updateExisting} onChange={(event) => changeOptions({ ...options, updateExisting: event.target.checked })} /> Update existing products
          </label>
          <label className="check">
            <input type="checkbox" checked={options.replaceStock} onChange={(event) => changeOptions({ ...options, replaceStock: event.target.checked })} /> Replace stock counts of sizes already in the shop
          </label>
          <label className="check">
            <input type="checkbox" checked={publish} onChange={(event) => setPublish(event.target.checked)} /> Publish rows that are complete (name, category, price, size and photo)
          </label>
          <label className="check">
            <input type="checkbox" checked={useAi} disabled={!aiEnabled} onChange={(event) => setUseAi(event.target.checked)} /> Fill missing name, category and colour from the photo with AI
            {aiEnabled ? "" : " (needs GEMINI_API_KEY)"}
          </label>
        </fieldset>
        <label className="import-photos">
          Product photos (optional), named by code such as K12-1.jpg
          <input type="file" multiple accept={PRODUCT_IMAGE_MIME_TYPES.join(",")} disabled={Boolean(busy)} onChange={(event) => setPhotos([...(event.target.files ?? [])])} />
        </label>
        {photos.length ? (
          <>
            <label className="check">
              <input type="checkbox" checked={addPhotos} disabled={Boolean(busy)} onChange={(event) => setAddPhotos(event.target.checked)} /> Also add to products that already have photos
            </label>
            {preview ? (
              <p className="muted small" role="status">
                {photos.length - matched.unmatched.length} of {plural(photos.length, "photo")} matched to a code.
                {matched.unmatched.length ? ` Not matched: ${matched.unmatched.slice(0, 5).join(", ")}${matched.unmatched.length > 5 ? ` and ${matched.unmatched.length - 5} more` : ""}.` : ""}
              </p>
            ) : null}
          </>
        ) : null}
        <div className="button-row">
          <button type="button" className="secondary" disabled={Boolean(busy) || !text.trim()} onClick={() => void runPreview(text, options)}>{busy === "preview" ? "Checking…" : "Preview"}</button>
        </div>
      </section>

      <div aria-live="polite" className="import-status">
        {error ? <p className="form-status error" role="alert">{error}</p> : null}
        {progress ? <p className="muted"><span className="spinner spinner-inline" aria-hidden="true" /> {progress}</p> : null}
      </div>

      {preview ? (
        <section className="panel" aria-labelledby="preview-heading">
          <h2 id="preview-heading">3. Preview</h2>
          <p role="status">
            {counts.new ?? 0} new, {counts.update ?? 0} to update, {counts.unchanged ?? 0} unchanged{counts.skipped ? `, ${counts.skipped} skipped (updating is off)` : ""}, {plural(counts.error ?? 0, "error")}.
          </p>
          {preview.ignoredColumns.length ? <p className="muted small">Columns not used: {preview.ignoredColumns.join(", ")}.</p> : null}
          <div className="import-actions">
            <button type="button" disabled={Boolean(busy) || toDo === 0} onClick={() => void runImport()}>{busy === "import" ? "Importing…" : "Import"}</button>
            {busy === "import" ? <button type="button" className="secondary" onClick={() => (stop.current = true)}>Stop</button> : null}
            {toDo === 0 ? <span className="muted">Nothing to import.</span> : null}
          </div>
          <div className="import-table" role="table" aria-label="What each row will do">
            <div className="import-tr import-th" role="row">
              <span role="columnheader">Line</span>
              <span role="columnheader">Product</span>
              <span role="columnheader">Result</span>
              <span role="columnheader">Details</span>
            </div>
            {preview.rows.map((row) => {
              const kind = kindOf(row);
              const rowPhotos = matched.byCode.get(row.code)?.length ?? 0;
              return (
                <div className="import-tr" role="row" key={row.line}>
                  <span role="cell" className="muted"><span className="import-line">Line </span>{row.line}</span>
                  <span role="cell"><strong>{row.sku || "no code"}</strong>{row.name ? <span className="muted small">{row.name}</span> : null}</span>
                  <span role="cell"><span className={`import-kind ${kind}`}>{KIND_LABELS[kind]}</span></span>
                  <span role="cell" className="import-details">
                    {row.error ? <span>{row.error}</span> : null}
                    {row.kind === "new" ? <span>{[row.price, row.sizes || "no sizes"].join(" · ")}</span> : null}
                    {row.kind === "new" && kind === "error" ? <span>Needs a {missing(row).join(" and a ")}{aiEnabled ? ", or a photo with AI filling on" : ""}.</span> : null}
                    {willRead(row) ? <span>AI will fill {row.blank.join(", ")} from the photo.</span> : null}
                    {row.changes.map((change) => <span key={change.label}>{change.label}: <s className="muted">{change.from}</s> → {change.to}</span>)}
                    {rowPhotos && kind !== "error" && kind !== "skipped" ? <span>{takesPhotos(row) ? plural(rowPhotos, "photo") : `${plural(rowPhotos, "photo")} not added (it has photos)`}</span> : null}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {report ? (
        <section className="panel" aria-labelledby="report-heading">
          <h2 id="report-heading" ref={reportHeading} tabIndex={-1}>{report.stopped ? "Import stopped" : "Import finished"}</h2>
          <p role="status">{report.summary}</p>
          {report.notes.length ? <ul className="bulk-details">{report.notes.map((note, index) => <li key={index}>{note}</li>)}</ul> : null}
          <div className="import-table" role="table" aria-label="Result of each row">
            <div className="import-tr import-th" role="row">
              <span role="columnheader">Line</span>
              <span role="columnheader">Product</span>
              <span role="columnheader">Result</span>
              <span role="columnheader">Details</span>
            </div>
            {report.rows.map((row) => (
              <div className="import-tr" role="row" key={row.line}>
                <span role="cell" className="muted"><span className="import-line">Line </span>{row.line}</span>
                <span role="cell">{row.productId ? <Link href={`/admin/products/${row.productId}`} prefetch={false}>{row.sku}</Link> : <strong>{row.sku || "no code"}</strong>}</span>
                <span role="cell"><span className={`import-kind ${row.outcome}`}>{OUTCOME_LABELS[row.outcome]}</span></span>
                <span role="cell" className="import-details">{row.message}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
