import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { checkAdmin } from "@/auth/admin";
import { safeAdminRedirect } from "@/auth/admin-email";
import { signIn } from "./actions";

export const metadata: Metadata = { title: "Sign in · Huzaifa Commerce Desk", robots: { index: false } };

const errorMessages: Record<string, string> = {
  invalid: "Email or password is incorrect.",
  forbidden: "This account is not allowed to use the admin console.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeAdminRedirect(params.next);
  const errorKey = typeof params.error === "string" ? params.error : undefined;

  const admin = await checkAdmin();
  if (admin.ok) redirect(next);

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2 self-center font-medium">
          <div className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>H</div>
          Huzaifa Commerce Desk
        </div>
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-xl">Admin sign in</CardTitle>
            <CardDescription>Catalog, orders, conversations and handoffs.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={signIn}>
              <input type="hidden" name="next" value={next} />
              <FieldGroup>
                {errorKey && errorMessages[errorKey] ? (
                  <Alert variant="destructive" role="alert">
                    <CircleAlert />
                    <AlertDescription>{errorMessages[errorKey]}</AlertDescription>
                  </Alert>
                ) : null}
                <Field>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <Input id="email" name="email" type="email" autoComplete="email" required />
                </Field>
                <Field>
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <Input id="password" name="password" type="password" autoComplete="current-password" required />
                </Field>
                <Field>
                  <Button type="submit">Sign in</Button>
                </Field>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
