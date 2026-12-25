import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { changePassword } from "./actions";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const session = await requireAdmin();
  return (
    <PageBody>
      <PageHeader title="Account" description={<>Signed in as <span className="font-medium break-all text-foreground">{session.email}</span></>} />
      <PasswordForm email={session.email} action={changePassword} />
    </PageBody>
  );
}
