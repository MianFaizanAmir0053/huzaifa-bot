import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/orders/cart";

type Variant = "default" | "secondary" | "destructive" | "outline";

const ORDER: Record<OrderStatus, { label: string; variant: Variant }> = {
  draft: { label: "Cart", variant: "outline" },
  placed: { label: "New", variant: "default" },
  confirmed: { label: "Confirmed", variant: "secondary" },
  packed: { label: "Packed", variant: "secondary" },
  shipped: { label: "Shipped", variant: "secondary" },
  delivered: { label: "Delivered", variant: "outline" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, variant } = ORDER[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const PRODUCT: Record<"draft" | "active" | "archived", { label: string; variant: Variant }> = {
  active: { label: "Active", variant: "default" },
  draft: { label: "Draft", variant: "secondary" },
  archived: { label: "Archived", variant: "outline" },
};

export function ProductStatusBadge({ status }: { status: "draft" | "active" | "archived" }) {
  const { label, variant } = PRODUCT[status];
  return <Badge variant={variant}>{label}</Badge>;
}
