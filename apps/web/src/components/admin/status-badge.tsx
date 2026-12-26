import { Badge } from "@/components/ui/badge";

// Live is the normal state, so it stays quiet; a draft is work to finish.
const PRODUCT: Record<"draft" | "active" | "archived", { label: string; variant: "ghost" | "secondary" | "outline" }> = {
  active: { label: "Active", variant: "ghost" },
  draft: { label: "Draft", variant: "secondary" },
  archived: { label: "Archived", variant: "outline" },
};

export function ProductStatusBadge({ status }: { status: "draft" | "active" | "archived" }) {
  const { label, variant } = PRODUCT[status];
  return <Badge variant={variant}>{label}</Badge>;
}
