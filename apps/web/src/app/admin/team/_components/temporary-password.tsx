import { CopyButton } from "@/components/admin/copy-button";

// A new staff password, shown this once: nothing keeps it where the owner could look it up again.
export function TemporaryPassword({ email, password, loginUrl }: { email: string; password: string; loginUrl: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4">
      <p className="text-sm">
        Temporary password for <span className="font-medium break-all">{email}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-md border bg-background px-3 py-1.5 font-mono text-base tracking-wide select-all">{password}</code>
        <CopyButton text={password} label="Copy password" />
      </div>
      <p className="text-sm text-muted-foreground">
        Give it to them yourself, in person or in a private message. It&apos;s shown only this once. They sign in at{" "}
        <span className="font-medium text-foreground break-all">{loginUrl}</span> and can change it under Account.
      </p>
    </div>
  );
}
