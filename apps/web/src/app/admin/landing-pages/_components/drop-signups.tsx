"use client";

import { Download, Trash2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { AnchorButton } from "@/components/admin/link-button";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { defaultDropMessage, fillDropMessage, signupsCsv, whatsappLink, type AdminDropSignup } from "@/landing/drops";
import { KARACHI_DATE_TIME } from "@/landing/pages";
import type { SignupChange } from "../actions";

const PAGE_SIZE = 100;

type Props = {
  title: string;
  slug: string;
  // The page's full address for the message; null when the site address isn't configured.
  url: string | null;
  open: boolean;
  opensLabel: string | null;
  signups: AdminDropSignup[];
  capped: boolean;
  mark: (signupId: string, messaged: boolean) => Promise<SignupChange>;
  remove: (signupId: string) => Promise<SignupChange>;
};

// Who asked to hear when the drop opens. Once it's open the owner messages them one by one: each Message button
// opens WhatsApp with the text ready, and the owner presses send there. Nothing is sent from this page.
export function DropSignups({ title, slug, url, open, opensLabel, signups, capped, mark, remove }: Props) {
  const id = useId();
  const [template, setTemplate] = useState(() => defaultDropMessage(title, url));
  // Changes made on this page, until the next reload brings them from the server.
  const [messaged, setMessaged] = useState<Record<string, string | null>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [onlyWaiting, setOnlyWaiting] = useState(open);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();

  const list = signups
    .filter((signup) => !removed.has(signup.id))
    .map((signup) => {
      if (!(signup.id in messaged)) return signup;
      const messagedAt = messaged[signup.id] ?? null;
      return { ...signup, messagedAt, messagedLabel: messagedAt ? "just now" : null };
    });
  const waiting = list.filter((signup) => !signup.messagedAt).length;
  const filtered = open && onlyWaiting ? list.filter((signup) => !signup.messagedAt) : list;
  const visible = filtered.slice(0, shown);

  function changeMessaged(signup: AdminDropSignup, value: boolean) {
    const before = signup.messagedAt;
    setError("");
    setMessaged((current) => ({ ...current, [signup.id]: value ? new Date().toISOString() : null }));
    startTransition(async () => {
      const result = await mark(signup.id, value);
      if (!result.ok) {
        setError(result.error);
        setMessaged((current) => ({ ...current, [signup.id]: before }));
      }
    });
  }

  function removeSignup(signup: AdminDropSignup) {
    if (!window.confirm(`Take ${signup.name ? `${signup.name} (${signup.phoneLabel})` : signup.phoneLabel} off the list?`)) return;
    setError("");
    setRemoved((current) => new Set(current).add(signup.id));
    startTransition(async () => {
      const result = await remove(signup.id);
      if (!result.ok) {
        setError(result.error);
        setRemoved((current) => {
          const next = new Set(current);
          next.delete(signup.id);
          return next;
        });
      }
    });
  }

  function download() {
    const csv = signupsCsv(list, (iso) => KARACHI_DATE_TIME.format(new Date(iso)));
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `${slug}-signups.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Sign-ups ({list.length})</h2>
        </CardTitle>
        <CardDescription>
          {open
            ? "It's open. Each Message button opens WhatsApp with the message ready; you press send there, one person at a time."
            : `People who asked to hear when it opens${opensLabel ? ` (${opensLabel}, Pakistan time)` : ""}. Once it's open, you can message each of them from here.`}
        </CardDescription>
        {list.length ? (
          <CardAction>
            <Button type="button" variant="outline" size="sm" onClick={download}>
              <Download data-icon="inline-start" aria-hidden="true" /> Download CSV
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{open ? "No one signed up for this drop." : "No one yet. Share the link: people who open it before the drop can leave their number."}</p>
        ) : (
          <>
            {open ? (
              <Field>
                <FieldLabel htmlFor={`${id}-message`}>Message</FieldLabel>
                <Textarea id={`${id}-message`} value={template} onChange={(event) => setTemplate(event.target.value)} rows={3} maxLength={1000} />
                <FieldDescription>{"{name}"} becomes the person&apos;s first name, or nothing when they didn&apos;t give one.</FieldDescription>
              </Field>
            ) : null}
            {open ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {waiting ? `${waiting} not messaged yet` : "Everyone has been messaged."}
                </p>
                <Button type="button" variant="ghost" size="sm" aria-pressed={!onlyWaiting} onClick={() => setOnlyWaiting((value) => !value)}>
                  {onlyWaiting ? "Show everyone" : "Show only who's left"}
                </Button>
              </div>
            ) : null}
            {capped ? <p className="text-sm text-muted-foreground">Showing the newest {signups.length.toLocaleString("en-PK")}; the CSV has the same.</p> : null}
            {visible.length ? (
              <div className="overflow-hidden rounded-lg border">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead scope="col" className="pl-3">Name</TableHead>
                      <TableHead scope="col">WhatsApp</TableHead>
                      <TableHead scope="col">Signed up</TableHead>
                      {open ? <TableHead scope="col">Message</TableHead> : null}
                      <TableHead scope="col" className="pr-3"><span className="sr-only">Remove</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((signup) => (
                      <TableRow key={signup.id}>
                        <TableCell className="pl-3">{signup.name ?? <span className="text-muted-foreground">No name</span>}</TableCell>
                        <TableCell className="tabular-nums">{signup.phoneLabel}</TableCell>
                        <TableCell className="text-muted-foreground">{signup.createdLabel}</TableCell>
                        {open ? (
                          <TableCell>
                            {signup.messagedAt ? (
                              <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                                Messaged {signup.messagedLabel}
                                <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => changeMessaged(signup, false)}>
                                  Undo
                                </Button>
                              </span>
                            ) : (
                              <AnchorButton
                                size="sm"
                                href={whatsappLink(signup.phone, fillDropMessage(template, signup.name))}
                                target="_blank"
                                rel="noopener"
                                onClick={() => changeMessaged(signup, true)}
                              >
                                Message
                                <span className="sr-only"> {signup.name ?? signup.phoneLabel} on WhatsApp (opens in a new tab)</span>
                              </AnchorButton>
                            )}
                          </TableCell>
                        ) : null}
                        <TableCell className="pr-3 text-right">
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${signup.name ?? signup.phoneLabel}`} onClick={() => removeSignup(signup)}>
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Everyone has been messaged.</p>
            )}
            {filtered.length > shown ? (
              <Button type="button" variant="outline" className="self-start" onClick={() => setShown((count) => count + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, filtered.length - shown)} more
              </Button>
            ) : null}
          </>
        )}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
