import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthEnvironment } from "@/config/env";
import { isValidCode, normalizeCode } from "@/influencers/links";

// Store pages opened with ?ref=<code> go through the influencer's link (/r/<code>), which remembers who sent the
// visitor and comes back to the same page without the ref.
function referral(request: NextRequest, ref: string): NextResponse {
  const page = request.nextUrl.clone();
  page.searchParams.delete("ref");
  const code = normalizeCode(ref);
  if (!isValidCode(code)) return NextResponse.redirect(page, 307);
  const link = request.nextUrl.clone();
  link.pathname = `/r/${code}`;
  link.search = "";
  const to = page.pathname + page.search;
  if (to !== "/") link.searchParams.set("to", to);
  return NextResponse.redirect(link, 307);
}

// Refreshes the Supabase session cookie and bounces signed-out visitors away from /admin.
// This is an optimistic gate only; admin pages re-check identity and membership via requireAdmin().
export async function proxy(request: NextRequest) {
  const ref = request.nextUrl.searchParams.get("ref");
  const { pathname } = request.nextUrl;
  if (ref !== null && !pathname.startsWith("/admin") && pathname !== "/login") return referral(request, ref);

  const { supabaseUrl, supabasePublicKey } = getAuthEnvironment();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabasePublicKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (!signedIn && request.nextUrl.pathname.startsWith("/admin")) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/login",
    // Store pages only when they carry ?ref=, so ordinary visits never run the proxy.
    { source: "/((?!api|r/|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)", has: [{ type: "query", key: "ref" }] },
  ],
};
