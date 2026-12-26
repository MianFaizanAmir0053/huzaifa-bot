import "server-only";
import { headers } from "next/headers";
import { getAppBaseUrl } from "@/config/env";

// This site's public address, for links that leave it (WhatsApp messages, shared links). APP_BASE_URL or Vercel's
// production URL when set; otherwise the address this request came in on (a preview or `next dev`).
export async function siteOrigin(): Promise<string> {
  const base = getAppBaseUrl();
  if (base) return base;
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const protocol = list.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${protocol}://${host}`;
}
