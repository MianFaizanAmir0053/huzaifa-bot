import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { createInfluencer } from "../actions";
import { InfluencerForm } from "../_components/influencer-form";

export const metadata: Metadata = { title: "Add influencer" };

export default async function NewInfluencerPage() {
  await requireAdmin();
  return (
    <PageBody className="mx-auto w-full max-w-2xl">
      <PageHeader title="Add influencer" description="Next you get their link to send them." />
      <InfluencerForm action={createInfluencer} />
    </PageBody>
  );
}
