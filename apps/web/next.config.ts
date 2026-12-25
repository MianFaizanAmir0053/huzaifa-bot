import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Product photos are resized by Next from the Supabase project this build is configured for, and nowhere else.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const imageOrigin = supabaseUrl ? new URL(supabaseUrl) : null;
const localImages = imageOrigin !== null && ["localhost", "127.0.0.1"].includes(imageOrigin.hostname);

// While developing, phones on the same Wi-Fi may open the site at this computer's own address (the workers' photo page).
const homeNetwork = Object.values(networkInterfaces())
  .flat()
  .flatMap((address) => (address?.family === "IPv4" && !address.internal && address.address.startsWith("192.168.") ? [address.address] : []));

const nextConfig: NextConfig = {
  allowedDevOrigins: homeNetwork,
  poweredByHeader: false,
  // Next's own badge would sit on the order button on a phone. Errors still show while developing.
  devIndicators: false,
  // The admin sends product photos through an action, already shrunk (PHOTO_MAX_BYTES is 4 MB).
  experimental: { serverActions: { bodySizeLimit: "4.2mb" } },
  images: {
    remotePatterns: imageOrigin ? [new URL("/storage/v1/object/public/product-images/**", imageOrigin)] : [],
    // Stored photos never change under the same address.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Only a local Supabase (npx supabase start) sits on a private address.
    dangerouslyAllowLocalIP: localImages,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The catalog lives on the front page now (filters keep their query string). Links to the pages that went with
  // online ordering, collections and influencer links, already shared or saved, open the catalog instead of a 404.
  // Admin sections that were removed open Today instead: older WhatsApp alerts link to orders and open carts.
  async redirects() {
    const retired = ["/checkout", "/track", "/saved", "/collections", "/collections/:slug", "/order/:token", "/r/:code"];
    const retiredAdmin = ["orders", "customers", "team", "analytics", "landing-pages", "influencers"].map((section) => `/admin/${section}/:path*`);
    return [
      { source: "/shop", destination: "/", permanent: true },
      ...retired.map((source) => ({ source, destination: "/", permanent: false })),
      ...retiredAdmin.map((source) => ({ source, destination: "/admin", permanent: false })),
    ];
  },
};

export default nextConfig;
