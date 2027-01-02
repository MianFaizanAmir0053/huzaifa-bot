import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings } from "@/shop/settings-store";
import { loadPlainItems } from "@/storefront/catalog";
import { loadAsks } from "@/unanswered/queries";
import { QuestionsBoard } from "./questions-board";
import { viewOf } from "./view";

export const metadata: Metadata = { title: "Bot didn't know" };

export default async function QuestionsPage() {
  await requireAdmin();
  const loaded = await Promise.all([createSupabaseServerClient().then(loadAsks), loadPlainItems(), loadShopSettings(createSupabaseServiceClient(), { fresh: true })]).catch((error: unknown) => {
    console.error("Loading the questions failed", error);
    return null;
  });

  return (
    <PageBody>
      <PageHeader title="Bot didn't know" description="Questions the bot couldn't answer in the last 90 days, most asked first. Answer one here and the bot knows it from then on." />
      {loaded ? (
        <QuestionsBoard questions={viewOf(...loaded)} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription className="text-destructive">Couldn&apos;t load the questions right now. Refresh in a moment.</AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
