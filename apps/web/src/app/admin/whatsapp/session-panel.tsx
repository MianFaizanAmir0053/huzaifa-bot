"use client";

import { CircleAlert, RefreshCw, Unplug } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import type { GatewayResult, GatewaySession } from "@/gateway/admin-client";
import { FormStatus } from "@/components/admin/form-status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { refreshGatewaySession, requestPairingCode, runGatewayCommand } from "./actions";

const reasonText: Record<string, string> = {
  not_configured: "Set GATEWAY_BASE_URL and GATEWAY_ADMIN_TOKEN on the web server.",
  unreachable: "The gateway is not reachable. Is it running?",
  unauthorized: "The gateway rejected the admin token. GATEWAY_ADMIN_TOKEN must match on both sides.",
  bad_response: "The gateway sent an unexpected response.",
};

const stateText: Record<GatewaySession["state"], string> = {
  starting: "Starting WhatsApp…",
  qr_pending: "Scan this QR code to link the bot's number",
  authenticated: "Linked. Loading chats…",
  ready: "Connected",
  disconnected: "Disconnected",
  error: "Error",
};

// The dot by the state: solid when connected, pulsing while it gets there, red when something is wrong.
const dotClass: Record<GatewaySession["state"] | "unresponsive", string> = {
  starting: "bg-muted-foreground animate-pulse",
  qr_pending: "bg-muted-foreground animate-pulse",
  authenticated: "bg-muted-foreground animate-pulse",
  ready: "bg-primary",
  disconnected: "bg-destructive",
  error: "bg-destructive",
  unresponsive: "bg-destructive animate-pulse",
};

// Relative to this render; the panel re-renders on every poll. The server's render runs a moment earlier,
// hence suppressHydrationWarning wherever this is shown.
function ago(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1_000));
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

const LAST_CHANGE = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "Asia/Karachi" });

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertDescription className="text-destructive">{children}</AlertDescription>
    </Alert>
  );
}

export function SessionPanel({ initial }: { initial: GatewayResult<GatewaySession> }) {
  const [result, setResult] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [pending, startTransition] = useTransition();
  const ready = result.ok && result.data.state === "ready";

  useEffect(() => {
    // Poll quickly while linking so a fresh QR appears (they rotate every ~20s); slowly once connected.
    const timer = setInterval(async () => setResult(await refreshGatewaySession()), ready ? 15_000 : 3_000);
    return () => clearInterval(timer);
  }, [ready]);

  // Unlinking is confirmed in the dialog first.
  function run(command: "logout" | "reinitialize") {
    startTransition(async () => {
      const outcome = await runGatewayCommand(command);
      setNotice(outcome.ok ? (command === "logout" ? "Unlinking… a new QR code will appear." : "Restarting the WhatsApp session…") : reasonText[outcome.reason ?? ""] ?? "Command failed.");
      setResult(await refreshGatewaySession());
    });
  }

  if (!result.ok) {
    return <Problem>{reasonText[result.reason]}</Problem>;
  }

  const session = result.data;
  const connected = session.state === "ready";
  // Connected but failing its liveness checks: the gateway restarts it if that goes on.
  const unresponsive = connected && session.healthy === false;
  const muted = "text-sm text-muted-foreground";
  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className={cn("size-2.5 shrink-0 rounded-full", dotClass[unresponsive ? "unresponsive" : session.state])} aria-hidden="true" />
          <strong className="font-medium">{stateText[session.state]}</strong>
        </CardTitle>
        {session.phoneNumber ? (
          <CardAction>
            <Badge variant="outline" className="tabular-nums">+{session.phoneNumber}</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {session.detail && session.state !== "ready" ? <p className={muted}>{session.detail}</p> : null}
        {session.reconnectAttempts && session.state !== "ready" ? <p className={muted}>Reconnect attempts: {session.reconnectAttempts}</p> : null}
        {unresponsive ? (
          <Problem>Not responding — restarting if it doesn&apos;t recover</Problem>
        ) : connected && session.lastHealthCheckAt ? (
          <p className={muted} suppressHydrationWarning>
            Connection check OK {ago(session.lastHealthCheckAt)}
          </p>
        ) : null}
        {connected && session.lastInboundAt ? (
          <p className={muted} suppressHydrationWarning>
            Last message received {ago(session.lastInboundAt)}
          </p>
        ) : null}
        {connected && session.missedMessageCheck === false ? (
          <Problem>
            Can&apos;t read the chat list, so messages WhatsApp fails to report would go unanswered. Restart the session; if it keeps
            happening, whatsapp-web.js needs an update.
          </Problem>
        ) : null}
        {session.recoveredMessages ? <p className={muted}>Recovered {count(session.recoveredMessages, "missed message")} since the gateway started</p> : null}
        {session.ignoredSavedContacts ? <p className={muted}>Ignoring {count(session.ignoredSavedContacts, "message")} from saved contacts</p> : null}
        {session.lastAutoRestartAt ? (
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            Restarted itself {ago(session.lastAutoRestartAt)}
            {session.lastAutoRestartReason ? `: ${session.lastAutoRestartReason}` : ""}
          </p>
        ) : null}

        {session.state === "qr_pending" && session.qrDataUrl ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from the gateway */}
            <img src={session.qrDataUrl} alt="WhatsApp link QR code" width={280} height={280} className="h-auto max-w-full rounded-lg border" />
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
              <li>Open WhatsApp on the bot&apos;s phone.</li>
              <li>Settings → Linked devices → Link a device.</li>
              <li>Point the camera at this code.</li>
            </ol>
          </div>
        ) : null}

        {session.state === "qr_pending" ? (
          <>
            <Separator />
            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">QR not working? Link with phone number</h2>
              {session.pairingCode ? (
                <>
                  <p className="font-mono text-3xl font-semibold tracking-widest break-all" aria-label="Pairing code">{session.pairingCode}</p>
                  <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
                    <li>On the bot&apos;s phone: Settings → Linked devices → Link a device.</li>
                    <li>Tap &quot;Link with phone number instead&quot;.</li>
                    <li>Enter this code. It expires in a few minutes.</li>
                  </ol>
                </>
              ) : (
                <form
                  className="flex flex-col gap-2 sm:flex-row sm:items-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const phone = String(new FormData(event.currentTarget).get("phone") ?? "");
                    startTransition(async () => {
                      const outcome = await requestPairingCode(phone);
                      setNotice(outcome.ok ? null : outcome.error);
                      setResult(await refreshGatewaySession());
                    });
                  }}
                >
                  <Field className="sm:max-w-xs">
                    <FieldLabel htmlFor="pairing-phone">Bot&apos;s WhatsApp number</FieldLabel>
                    <Input id="pairing-phone" name="phone" inputMode="tel" placeholder="923001234567" required />
                  </Field>
                  <Button type="submit" variant="outline" disabled={pending}>{pending ? <><Spinner aria-hidden="true" /> Requesting…</> : "Get code"}</Button>
                </form>
              )}
            </div>
          </>
        ) : null}
        {notice ? <FormStatus state={{ message: notice }} /> : null}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => run("reinitialize")} disabled={pending}>
          <RefreshCw aria-hidden="true" /> Restart session
        </Button>
        {ready ? (
          <AlertDialog open={confirmUnlink} onOpenChange={setConfirmUnlink}>
            <AlertDialogTrigger render={<Button type="button" variant="destructive" disabled={pending} />}>
              <Unplug aria-hidden="true" /> Unlink number
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Unlink this WhatsApp number?</AlertDialogTitle>
                <AlertDialogDescription>The bot stops replying until you scan a new QR code.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    setConfirmUnlink(false);
                    run("logout");
                  }}
                >
                  Unlink number
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
        {/* One locale and time zone, so the server's text matches the browser's (Pakistan time, like the rest of the admin). */}
        {session.updatedAt ? <p className="w-full text-xs text-muted-foreground">Last change {LAST_CHANGE.format(new Date(session.updatedAt))}</p> : null}
      </CardFooter>
    </Card>
  );
}
