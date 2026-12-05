import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { createLandingPage } from "../actions";
import { NewPageForm } from "./new-page-form";

export const metadata: Metadata = { title: "New landing page" };

export default async function NewLandingPage() {
  await requireAdmin();
  return (
    <PageBody className="mx-auto w-full max-w-2xl">
      <PageHeader title="New landing page" description="Start with a title. Next you add the cover photo, the text and the products; it stays a draft until you publish it." />
      <NewPageForm action={createLandingPage} />
    </PageBody>
  );
}
