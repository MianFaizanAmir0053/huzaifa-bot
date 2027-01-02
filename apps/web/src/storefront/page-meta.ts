import type { Metadata } from "next";
import { getShop } from "./catalog";

// Title, description and the preview that WhatsApp and others show for a link. A page's own openGraph takes the place of
// the whole one in the layout, so it is complete here.
export async function pageMeta(title: string, description: string, path: string): Promise<Metadata> {
  const shop = await getShop();
  const name = shop.shopName || "Shop";
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: name, type: "website", locale: "en_PK", url: path, title: `${title} · ${name}`, description, images: [PREVIEW] },
  };
}

// app/opengraph-image.tsx
export const PREVIEW = { url: "/opengraph-image", width: 1200, height: 630 };
