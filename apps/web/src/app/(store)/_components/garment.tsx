import type { StaticImageData } from "next/image";
import type { Drawing } from "@/storefront/garments";
import drawings from "./garments.svg";

const FILE = (drawings as StaticImageData).src;

// The drawing that stands in for a photo (storefront/garments.ts).
export function Garment({ drawing }: { drawing: Drawing }) {
  const style = drawing.cloth ? ({ "--cloth": drawing.cloth, "--seam": drawing.pale ? "#000000bf" : "#ffffffd9" } as React.CSSProperties) : undefined;
  return (
    <svg className="garment" viewBox="0 0 300 400" style={style} aria-hidden="true">
      <use href={`${FILE}#${drawing.garment}`} />
    </svg>
  );
}
