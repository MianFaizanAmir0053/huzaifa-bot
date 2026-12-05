import { after, NextResponse, type NextRequest } from "next/server";
import { isAutomatedVisit, isRepeatVisit, isValidCode, normalizeCode, parseRefCookie, REF_COOKIE, REF_COOKIE_DAYS, refCookieValue, safeDestination } from "@/influencers/links";
import { countInfluencerVisit, findInfluencer } from "@/influencers/store";
import { clientHash } from "@/storefront/orders";

// An influencer's link: /r/<code>, optionally ?to=<page>. Remembers who sent the visitor for 30 days (the last
// link clicked wins), counts the visit and opens the store. An unknown or paused code still opens the store, so a
// follower never lands on an error.
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }): Promise<NextResponse> {
  const { code: raw } = await params;
  const destination = safeDestination(request.nextUrl.searchParams.get("to"), request.nextUrl.origin);
  // A relative address, so the visitor stays on whatever host they came in on.
  const response = new NextResponse(null, { status: 307, headers: { Location: destination, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });

  let code = "";
  try {
    code = normalizeCode(decodeURIComponent(raw));
  } catch {
    return response;
  }
  if (!isValidCode(code)) return response;
  const { automated, prefetch } = isAutomatedVisit(request.method, request.headers);
  // Link previews and crawlers follow the link to show the page; they get no cookie and count for nothing.
  if (automated) return response;

  const influencer = await findInfluencer(code);
  if (!influencer?.active) return response;

  const now = Date.now();
  const previous = parseRefCookie(request.cookies.get(REF_COOKIE)?.value);
  // A prefetch remembers the influencer but waits for the real click to count.
  const counts = !prefetch && !isRepeatVisit(previous, influencer.id, now);
  const countedAt = counts ? now : previous?.influencerId === influencer.id ? previous.countedAt : 0;
  response.cookies.set(REF_COOKIE, refCookieValue({ influencerId: influencer.id, countedAt }), {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    maxAge: REF_COOKIE_DAYS * 24 * 60 * 60,
    path: "/",
  });
  if (counts) {
    const hash = clientHash(request.headers);
    after(() => countInfluencerVisit(influencer.id, hash));
  }
  return response;
}
