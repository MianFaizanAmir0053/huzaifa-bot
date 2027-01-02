import type { MetadataRoute } from "next";
import { getShop } from "@/storefront/catalog";

export const dynamic = "force-dynamic";

// For "Add to home screen".
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const name = (await getShop()).shopName || "Shop";
  return {
    name,
    short_name: name,
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
