import { Check, Trash2, X } from "lucide-react";
import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";
import { ROLE_LABELS, ROLES_MIGRATION } from "@/auth/roles";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { storeOrigin } from "@/influencers/admin-queries";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { listTeam } from "@/team/admin";
import { ActionButton } from "../products/_components/action-button";
import { addStaff, removeStaff, resetStaffPassword } from "./actions";
import { AddStaffForm } from "./_components/add-staff-form";
import { ResetPasswordButton } from "./_components/reset-password-button";

export const metadata: Metadata = { title: "Team" };

const DAY = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
const MOMENT = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });

const STAFF_CAN = [
  "See every order, then confirm, pack, ship, deliver or cancel it, and message the customer about each step",
  "Add notes and tracking numbers to orders",
  "See products and their stock, and add, reorder or remove product photos",
];
const STAFF_CANNOT = [
  "Change prices, stock, sizes or product details, or add and delete products",
  "Open WhatsApp chats or the Customers page",
  "See analytics, influencers, landing pages, store settings or the WhatsApp connection",
  "Export orders, import products or manage the team",
];

export default async function TeamPage() {
  const admin = await requireAdmin();
  const [team, origin] = await Promise.all([listTeam(createSupabaseServiceClient()), storeOrigin()]);
  const loginUrl = `${origin}/login`;

  if (!team.ready) {
    return (
      <PageBody>
        <PageHeader title="Team" />
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Staff accounts are off</EmptyTitle>
            <EmptyDescription>Apply the database migration {ROLES_MIGRATION} in Supabase to switch them on.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PageBody>
    );
  }

  const hasStaff = team.members.some((member) => member.role === "staff");
  return (
    <PageBody>
      <PageHeader title="Team" description="The people who can sign in to this admin. Staff look after product photos and orders; everything else stays with you." />

      <Card>
        <CardHeader>
          <CardTitle>Add staff</CardTitle>
          <CardDescription>They get their own sign-in. You&apos;ll see a temporary password to give them.</CardDescription>
        </CardHeader>
        <CardContent>
          <AddStaffForm action={addStaff} loginUrl={loginUrl} />
        </CardContent>
      </Card>

      <section aria-labelledby="team-members" className="flex flex-col gap-3">
        <h2 id="team-members" className="text-base font-medium">
          Members
        </h2>
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead scope="col" className="pl-4">Email</TableHead>
                <TableHead scope="col">Role</TableHead>
                <TableHead scope="col">Added</TableHead>
                <TableHead scope="col">Last signed in</TableHead>
                <TableHead scope="col" className="pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {team.members.map((member) => (
                <TableRow key={member.userId}>
                  <TableCell className="pl-4 font-medium">
                    {member.email}
                    {member.userId === admin.userId ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant={member.role === "owner" ? "default" : "secondary"}>{ROLE_LABELS[member.role]}</Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{DAY.format(new Date(member.addedAt))}</TableCell>
                  <TableCell className="tabular-nums">{member.lastSignInAt ? MOMENT.format(new Date(member.lastSignInAt)) : <span className="text-muted-foreground">Not yet</span>}</TableCell>
                  <TableCell className="pr-4">
                    {member.role === "staff" ? (
                      <div className="flex items-start justify-end gap-1">
                        <ResetPasswordButton email={member.email} loginUrl={loginUrl} action={resetStaffPassword.bind(null, member.userId)} />
                        <ActionButton
                          action={removeStaff.bind(null, member.userId)}
                          variant="icon"
                          ariaLabel={`Remove ${member.email}`}
                          confirmText="They can't sign in any more, and their account is deleted. Orders they handled keep their name in the history."
                          className="items-end"
                        >
                          <Trash2 aria-hidden="true" />
                        </ActionButton>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
        <p className="text-sm text-muted-foreground">
          {hasStaff ? "" : "No staff yet. "}Removing someone locks them out at once. A new password also signs them out on their phones, within the hour.
        </p>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>What staff can do</CardTitle>
          <CardDescription>Staff open the admin on the Orders page. The database checks the same rules, so hidden pages stay closed.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">They can</h3>
            <ul className="flex flex-col gap-2 text-sm">
              {STAFF_CAN.map((line) => (
                <li key={line} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">They can&apos;t</h3>
            <ul className="flex flex-col gap-2 text-sm">
              {STAFF_CANNOT.map((line) => (
                <li key={line} className="flex gap-2">
                  <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </PageBody>
  );
}
