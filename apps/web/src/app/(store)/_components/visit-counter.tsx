"use client";

import { useEffect } from "react";
import { track, trackVisit } from "./shopper";

export function VisitCounter() {
  useEffect(trackVisit, []);
  return null;
}

export function ProductViewCounter({ productId }: { productId: string }) {
  useEffect(() => track("view_product", productId), [productId]);
  return null;
}
