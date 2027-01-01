import { isUnknownSize } from "./admin/validation";

// A product whose sizes the shop hasn't recorded has a single size, "Ask us", and the till's count of all its pieces.
// When one piece is left, a worker can note its size (photos/sizes.ts). Then the product has two: that size with the
// piece, and "Ask us" at 0, which still has the till's code and gets its pieces back when new ones arrive.

type Size = { normalizedSize: string; stockQty: number } | { normalized_size: string; stock_qty: number };
const labelOf = (size: Size): string => ("normalizedSize" in size ? size.normalizedSize : size.normalized_size);
const stockOf = (size: Size): number => ("stockQty" in size ? size.stockQty : size.stock_qty);

// The sizes that customers and the admin see. "Ask us" without a piece says nothing beside a size that is recorded.
// `rows`: as the till counts them, before anything is set aside for orders.
export function sizesOf<Row extends Size>(rows: readonly Row[]): Row[] {
  const recorded = rows.some((row) => !isUnknownSize(labelOf(row)));
  return rows.filter((row) => !recorded || !isUnknownSize(labelOf(row)) || stockOf(row) !== 0);
}

// The size that was noted for the last piece, beside the empty "Ask us". Null for a product with sizes the shop typed in
// itself: more of them, more pieces, or a code of their own at the till.
export function notedIn<Row extends { normalized_size: string; stock_qty: number; variant_sku: string | null }>(rows: readonly Row[]): { unknown: Row; noted: Row } | null {
  const unknown = rows.find((row) => isUnknownSize(row.normalized_size));
  const noted = rows.find((row) => row !== unknown);
  return rows.length === 2 && unknown && noted && unknown.stock_qty === 0 && noted.stock_qty <= 1 && noted.variant_sku === null ? { unknown, noted } : null;
}
