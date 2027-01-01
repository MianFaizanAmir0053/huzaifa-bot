import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { FormStatus } from "@/components/admin/form-status";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { getGatewaySession } from "@/gateway/admin-client";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { adminChat } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { AdminNumberForm } from "./admin-number-form";
import { SessionPanel } from "./session-panel";

export const metadata: Metadata = { title: "WhatsApp" };

const ON_THE_BOTS_PC = "http://localhost:3000/admin/whatsapp";

export default async function WhatsAppPage() {
  await requireAdmin();
  const [initial, shop] = await Promise.all([getGatewaySession(), loadShopSettings(createSupabaseServiceClient(), { fresh: true }).catch(() => null)]);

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
          <SessionPanel initial={initial} websiteNumber={shop?.storefront.whatsappNumber} />
        )}
      </div>
      <section aria-labelledby="admin-number-title" className="flex max-w-3xl flex-col gap-4 border-t pt-6">
        <h2 id="admin-number-title" className="type-wide text-lg font-bold">Admin number</h2>
        <p className="text-muted-foreground">The bot&apos;s alerts go to this WhatsApp: orders, payments and customers who need a person. The bot doesn&apos;t answer messages from it.</p>
        {shop ? (
          <AdminNumberForm number={adminChat(shop, process.env.SUPPORT_WA_ID)?.split("@")[0]} botNumber={initial.ok ? initial.data.phoneNumber : undefined} />
        ) : (
          <FormStatus state={{ error: "Couldn't load the saved number right now. Refresh in a moment; nothing was changed." }} />
        )}
      </section>
    </PageBody>
  );
}
