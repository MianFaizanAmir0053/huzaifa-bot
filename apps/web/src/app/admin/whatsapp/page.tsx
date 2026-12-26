import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { getGatewaySession } from "@/gateway/admin-client";
import { SessionPanel } from "./session-panel";

export const metadata: Metadata = { title: "WhatsApp" };

const ON_THE_BOTS_PC = "http://localhost:3000/admin/whatsapp";

export default async function WhatsAppPage() {
  await requireAdmin();
  const initial = await getGatewaySession();

  return (
    <PageBody>
      <PageHeader title="WhatsApp" description="Link the bot's number and check that it's connected. Use a dedicated number, not your personal one." />
      <div className="max-w-3xl border-t pt-6">
        {!initial.ok && initial.reason === "elsewhere" ? (
          <div className="flex flex-col gap-3">
            <h2 className="type-wide text-2xl leading-tight font-bold">The bot runs on your PC</h2>
            <p className="text-muted-foreground">This website can&apos;t reach it. To link its number or check that it&apos;s connected, open this page on the PC where the bot runs (not the one with Candela) and sign in as you do here:</p>
            <p>
              <a href={ON_THE_BOTS_PC} className="font-medium break-all text-foreground underline underline-offset-4 hover:text-signal">
                {ON_THE_BOTS_PC}
              </a>
            </p>
          </div>
        ) : (
          <SessionPanel initial={initial} />
        )}
      </div>
    </PageBody>
  );
}
