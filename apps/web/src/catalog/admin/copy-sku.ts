// "K12" → "K12-COPY", then "K12-COPY-2"…: the first code nothing uses yet, within the 64 characters a code may have.
export function copySkuBase(sku: string): string {
  return `${sku.replace(/-COPY(?:-\d+)?$/, "").slice(0, 52)}-COPY`;
}

export function nextCopySku(sku: string, taken: ReadonlySet<string>): string {
  const base = copySkuBase(sku);
  for (let number = 1; ; number += 1) {
    const candidate = number === 1 ? base : `${base}-${number}`;
    if (!taken.has(candidate)) return candidate;
  }
}
