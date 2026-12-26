import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Wordmark } from "@/components/admin/wordmark";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { checkAdmin } from "@/auth/admin";
import { safeAdminRedirect } from "@/auth/admin-email";
import { signIn } from "./actions";

export const metadata: Metadata = { title: "Sign in · Huzaifa Collection", robots: { index: false } };

const errorMessages: Record<string, string> = {
  invalid: "Email or password is incorrect.",
  forbidden: "This account is not allowed to use the admin console.",
  unavailable: "Couldn't reach the sign-in service. Try again in a minute.",
  busy: "Too many sign-in attempts. Wait a few minutes and try again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeAdminRedirect(params.next);
  const errorKey = typeof params.error === "string" ? params.error : undefined;

  const admin = await checkAdmin();
  if (admin.ok) redirect(next);

  return (
    <main className="flex min-h-svh flex-col px-6 py-5">
      <Wordmark />
      <div className="mx-auto my-auto flex w-full max-w-sm flex-col gap-8 py-12">
        <h1 className="text-4xl">Admin sign in</h1>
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
              <Input id="email" name="email" type="email" autoComplete="email" required className="h-12" />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-12" />
            </Field>
            <Button type="submit" size="lg">Sign in</Button>
          </FieldGroup>
        </form>
      </div>
    </main>
  );
}
