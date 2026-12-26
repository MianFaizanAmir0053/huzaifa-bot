import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { getGatewaySession } from "@/gateway/admin-client";
import { SessionPanel } from "./session-panel";

export const metadata: Metadata = { title: "WhatsApp" };

export default async function WhatsAppPage() {
  await requireAdmin();
  const initial = await getGatewaySession();

  return (
    <PageBody>
      <PageHeader title="WhatsApp" description="Link the bot's number and check that it's connected. Use a dedicated number, not your personal one." />
      <div className="max-w-3xl border-t pt-6">
        <SessionPanel initial={initial} />
      </div>
    </PageBody>
  );
}
