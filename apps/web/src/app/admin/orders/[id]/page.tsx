import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { loadThumbnails } from "@/catalog/admin/queries";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { AdminOrder } from "@/orders/admin-order";
import { getOrder, listOrderEvents, loadPieces, paymentPictures, returnsBefore } from "@/orders/admin-queries";
import { isHeld, orderTotal } from "@/orders/order";
import { sizeFound } from "@/orders/texts";
import { offersCashFor, shopStatus } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { AutoRefresh } from "../../_components/auto-refresh";
import { changePieceSize, markAnswered, moveOrder, saveOrderDetails, saveOrderNote } from "../actions";
import { OrderView } from "./order-view";

export const metadata: Metadata = { title: "Order" };

// The message with the account numbers, for an order whose size the team has to look for first.
async function accountsFor(order: AdminOrder): Promise<string | null> {
  if (order.status !== "draft" || !isHeld(order)) return null;
  const shop = await loadShopSettings(createSupabaseServiceClient()).catch(() => null);
  return shop?.paymentAccounts ? sizeFound(order, shop.paymentAccounts, order.language, shopStatus(shop, new Date()), offersCashFor(orderTotal(order), shop)) : null;
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  const products = [...new Set(order.lines.map((line) => line.productId).filter(Boolean))];
  const [events, pieces, photos, pictures, accounts, cameBack] = await Promise.all([
    listOrderEvents(order.id),
    loadPieces(order),
    // The order can be read without them.
    loadThumbnails(products).catch(() => new Map<string, string>()),
    paymentPictures(order),
    accountsFor(order),
    returnsBefore(order),
  ]);
  return (
    <>
      <AutoRefresh intervalMs={60_000} />
      <OrderView
        order={order}
        events={events}
        pieces={pieces.map((piece, index) => ({ ...piece, photo: photos.get(order.lines[index]!.productId) ?? null }))}
        pictures={pictures}
        accounts={accounts}
        cameBack={cameBack}
        actions={{
          move: moveOrder.bind(null, order.id),
          changeSize: changePieceSize.bind(null, order.id),
          markAnswered: markAnswered.bind(null, order.id, order.updatedAt),
          saveDetails: saveOrderDetails.bind(null, order.id),
          saveNote: saveOrderNote.bind(null, order.id),
        }}
      />
    </>
  );
}
