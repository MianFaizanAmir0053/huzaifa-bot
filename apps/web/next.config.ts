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

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
};

export default nextConfig;
