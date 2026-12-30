import type { Metadata } from "next";
import { parseCustomerParams, pickCustomers } from "@/analytics/customers";
import { listCustomers } from "@/analytics/queries";
import { requireAdmin } from "@/auth/admin";
import type { RawParams } from "@/catalog/admin/product-list";
import { CustomersView } from "./customers-view";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseCustomerParams(await searchParams);
  return <CustomersView {...pickCustomers(await listCustomers(), params)} tab={params.tab} q={params.q} />;
}
