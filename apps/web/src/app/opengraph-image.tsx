import { ImageResponse } from "next/og";
import { getShop } from "@/storefront/catalog";
import { Hanger } from "./_hanger";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "The shop's name under a clothes hanger";
// The name comes from the settings.
export const dynamic = "force-dynamic";

// What WhatsApp, Instagram and others show for a link to a page without a photo of its own.
export default async function Preview() {
  const name = (await getShop()).shopName || "Shop";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 36, background: "#000", color: "#fff" }}>
        <Hanger width={300} />
        <div style={{ display: "flex", fontSize: name.length > 18 ? 76 : 104, letterSpacing: -3 }}>{name}</div>
        <div style={{ display: "flex", padding: "12px 30px", background: "#ffd400", color: "#000", fontSize: 38 }}>Pick your size, order on WhatsApp</div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
  );
}
