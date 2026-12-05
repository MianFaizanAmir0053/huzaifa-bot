import type { Metadata } from "next";
import { requireTeamMember } from "@/auth/admin";
import { ROLE_LABELS } from "@/auth/roles";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { changePassword } from "./actions";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const session = await requireTeamMember();
  return (
    <PageBody className="max-w-3xl">
      <PageHeader title="Account" description="Your own sign-in." />
      <Card>
        <CardHeader>
          <CardTitle>Signed in as</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium break-all">{session.email}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd>
              {ROLE_LABELS[session.role]}
              <span className="text-muted-foreground">{session.role === "owner" ? ": everything" : ": orders and product photos"}</span>
            </dd>
          </dl>
        </CardContent>
      </Card>
      <PasswordForm email={session.email} action={changePassword} />
    </PageBody>
  );
}
