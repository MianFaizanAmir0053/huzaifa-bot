import { Badge } from "@/components/ui/badge";
import { KARACHI_DATE_TIME, pageState, type LandingPage } from "@/landing/pages";

// Server component: "now" is the time of this render.
export function PageStateBadge({ page }: { page: Pick<LandingPage, "publishedAt"> }) {
  const state = pageState(page);
  if (state === "live") return <Badge>Live</Badge>;
  if (state === "scheduled") return <Badge variant="secondary">Goes live {KARACHI_DATE_TIME.format(new Date(page.publishedAt!))}</Badge>;
  return <Badge variant="outline">Draft</Badge>;
}
