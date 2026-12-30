import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import type { RawParams } from "@/catalog/admin/product-list";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { countWaitingOrders, listOrders } from "@/orders/admin-queries";
import { parseOrderParams } from "@/orders/search";
import { loadShopSettings } from "@/shop/settings-store";
import { AutoRefresh } from "../_components/auto-refresh";
import { OrdersView } from "./orders-view";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseOrderParams(await searchParams);
  const [orders, waiting, shop] = await Promise.all([
    listOrders(params.tab, params),
    countWaitingOrders().catch(() => null),
    loadShopSettings(createSupabaseServiceClient()).catch(() => null),
  ]);
  return (
    <>
      <AutoRefresh intervalMs={30_000} />
      <OrdersView {...params} orders={orders} waiting={waiting} takesOrders={shop?.takesOrders ?? true} />
    </>
  );
}
