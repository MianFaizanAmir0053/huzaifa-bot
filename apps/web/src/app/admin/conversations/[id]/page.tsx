import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "../../_components/auto-refresh";
import { deleteCustomerData, resumeBot, saveInternalNote, setLeadStatus } from "../actions";
import { ConversationActionButton } from "../action-button";
import { NoteForm } from "../note-form";
import { WhatsAppIcon } from "@/app/(store)/_components/whatsapp-icon";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getConversation } from "@/conversations/admin-queries";
import { moment } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { totalOf } from "@/orders/admin-order";
import { listConversationOrders } from "@/orders/admin-queries";
import { labelOf } from "@/orders/labels";

export const metadata: Metadata = { title: "Conversation" };

const stateText = {
  bot_active: "The bot is answering this customer.",
  handoff_requested: "Waiting for a person.",
  human_active: "Paused. You are handling this chat in WhatsApp.",
} as const;
const stateDots = { bot_active: "bg-foreground", handoff_requested: "bg-primary light:ring-1 light:ring-foreground", human_active: "bg-muted-foreground" } as const;
const leadVariants = { new: "default", contacted: "secondary", closed: "outline" } as const;

const sourceLabel = { customer: "Customer", agent: "Bot", human: "You", system: "System" } as const;
const languageLabel: Record<string, string> = { en: "English", ur: "Urdu", roman_ur: "Roman Urdu" };
const LINK = "font-medium text-foreground underline underline-offset-4 hover:text-signal";

function formatTime(iso: string) {
  return new Date(iso).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });
}

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [conversation, orders] = await Promise.all([getConversation(id), listConversationOrders(id).catch(() => [])]);
  if (!conversation) notFound();

  const { contact, lead } = conversation;
  const openHandoff = conversation.handoffs.find((handoff) => !handoff.resolved_at);
  const paused = conversation.state !== "bot_active";

  return (
    <PageBody>
      <AutoRefresh />
      <PageHeader
        back={{ href: "/admin/conversations", label: "Conversations" }}
        title={contact.label}
        actions={
          contact.phone ? (
            <AnchorButton href={`https://wa.me/${contact.phone}`} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon size={18} /> Open in WhatsApp
            </AnchorButton>
          ) : undefined
        }
      />

      <section aria-labelledby="bot-heading" className="flex flex-col gap-4 bg-card p-5 sm:p-6">
        <h2 id="bot-heading" className="sr-only">Bot status</h2>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <div className="flex min-w-0 flex-col gap-2">
            <p className="type-wide flex items-center gap-3 text-lg leading-snug font-bold">
              <span className={cn("size-3 shrink-0 rounded-full", stateDots[conversation.state])} aria-hidden="true" />
              {stateText[conversation.state]}
            </p>
            {openHandoff ? (
              <p className="text-sm text-muted-foreground">
                Asked for a person on {formatTime(openHandoff.requested_at)}. Reason: {openHandoff.reason}
              </p>
            ) : null}
          </div>
          {paused ? (
            <ConversationActionButton
              action={resumeBot.bind(null, conversation.id)}
              label="Resume bot"
              pendingLabel="Resuming…"
              variant="secondary"
              confirm={{ title: "Hand this chat back to the bot?" }}
            />
          ) : null}
        </div>
        {openHandoff?.notification_error ? (
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertDescription>
              The alert to your admin number did not send ({openHandoff.notification_error}). Check the WhatsApp connection.
            </AlertDescription>
          </Alert>
        ) : null}
      </section>

      <div className="grid items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-labelledby="messages-heading" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="messages-heading" className="type-wide text-lg font-bold">Messages</h2>
            <p className="text-sm text-muted-foreground">Messages you type in this chat on WhatsApp show up here as &quot;You&quot;.</p>
          </div>
          {conversation.failedDeliveries ? (
            <Alert variant="destructive" role={undefined}>
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>{conversation.failedDeliveries} bot message(s) failed to send.</AlertDescription>
            </Alert>
          ) : null}
          {/* flex-col-reverse on the scrolling box: it opens at the newest message, like WhatsApp. */}
          <div tabIndex={0} role="region" aria-label="Chat" className="flex max-h-[70svh] flex-col-reverse overflow-y-auto border-y py-5">
            <ol className="flex flex-col gap-4 pr-3">
              {conversation.messages.map((message) => {
                const outbound = message.direction === "outbound";
                return (
                  <li key={message.id} className={cn("flex max-w-[85%] flex-col gap-1 sm:max-w-[75%]", outbound ? "items-end self-end" : "items-start self-start")}>
                    <span className="text-xs text-muted-foreground">
                      <span className={cn(message.source === "human" && "font-semibold text-foreground")}>{sourceLabel[message.source]}</span> · {formatTime(message.occurredAt)}
                      {message.label ? <span> · {message.label}</span> : null}
                      {message.deliveryState === "failed" ? <strong className="font-medium text-destructive"> · not delivered</strong> : null}
                      {message.deliveryState === "pending" ? <span> · sending</span> : null}
                    </span>
                    {message.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL for a private customer photo
                      <img src={message.imageUrl} alt={message.label?.startsWith("video") ? "Moments of the customer's video" : "Photo sent by the customer"} loading="lazy" className="max-h-72 w-auto max-w-full object-contain" />
                    ) : null}
                    {message.text ? <span className={cn("max-w-full px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap", outbound ? "bg-card" : "bg-secondary")}>{message.text}</span> : null}
                    {message.unopened ? <span className="max-w-full border px-3.5 py-2.5 text-sm text-muted-foreground">{message.unopened}</span> : null}
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {orders.length ? (
            <Card size="sm" role="region" aria-labelledby="orders-heading">
              <CardHeader>
                <CardTitle>
                  <h2 id="orders-heading">Orders</h2>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-3">
                  {orders.map((order) => {
                    const label = labelOf(order);
                    return (
                      <li key={order.id} className="flex items-start justify-between gap-3">
                        <span className="flex min-w-0 flex-col">
                          <Link href={`/admin/orders/${order.id}`} className={cn(LINK, "w-fit")}>Order #{order.number}</Link>
                          <span className="text-muted-foreground">{totalOf(order)} · {moment(order.placedAt ?? order.createdAt)}</span>
                        </span>
                        <Badge variant={label.variant}>{label.text}</Badge>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <Card size="sm" role="region" aria-labelledby="customer-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="customer-heading">Customer</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 [&>dd]:break-words [&>dt]:text-muted-foreground">
                <dt>WhatsApp name</dt>
                <dd>{contact.display_name ?? "—"}</dd>
                <dt>Name they gave</dt>
                <dd>{contact.customer_name ?? lead?.customer_name ?? "—"}</dd>
                <dt>Location</dt>
                <dd>{contact.location ?? lead?.location ?? "—"}</dd>
                <dt>Number</dt>
                <dd>{contact.phone ? `+${contact.phone}` : contact.whatsapp_chat_id}</dd>
                <dt>Language</dt>
                <dd>{contact.preferred_language ? languageLabel[contact.preferred_language] : "—"}</dd>
                <dt>Last product</dt>
                <dd>
                  {conversation.activeProduct ? (
                    <Link href={`/admin/products/${conversation.activeProduct.id}`} className={LINK}>
                      {conversation.activeProduct.name}
                    </Link>
                  ) : (
                    "—"
                  )}
                </dd>
              </dl>
            </CardContent>
          </Card>

          <Card size="sm" role="region" aria-labelledby="lead-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="lead-heading" className="flex items-center justify-between gap-3">
                  Lead {lead ? <Badge variant={leadVariants[lead.status]} className="capitalize tracking-normal [font-stretch:100%]">{lead.status}</Badge> : null}
                </h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {lead ? (
                <>
                  {lead.interestedProducts.length ? (
                    <p className="text-muted-foreground">
                      Interested in:{" "}
                      {lead.interestedProducts.map((product, index) => (
                        <span key={product.id}>
                          {index ? ", " : ""}
                          <Link href={`/admin/products/${product.id}`} className={LINK}>
                            {product.name}
                          </Link>
                        </span>
                      ))}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-start gap-2">
                    {(["new", "contacted", "closed"] as const)
                      .filter((status) => status !== lead.status)
                      .map((status) => (
                        <ConversationActionButton key={status} action={setLeadStatus.bind(null, conversation.id, lead.id, status)} label={`Mark ${status}`} variant="secondary" />
                      ))}
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">A lead is created when the customer asks for a person.</p>
              )}
            </CardContent>
          </Card>

          <Card size="sm" role="region" aria-labelledby="note-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="note-heading">Internal note</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <NoteForm action={saveInternalNote.bind(null, conversation.id)} note={conversation.internalNote} />
            </CardContent>
          </Card>

          <Card size="sm" role="region" aria-labelledby="privacy-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="privacy-heading">Privacy</h2>
              </CardTitle>
              <CardDescription>
                Customer photos are deleted automatically after 30 days. If this customer asks you to delete their data, this removes their
                contact details, messages, photos, lead and orders permanently.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ConversationActionButton
                action={deleteCustomerData.bind(null, conversation.id)}
                label="Delete customer data"
                pendingLabel="Deleting…"
                variant="destructive"
                confirm={{ title: `Permanently delete everything stored about ${contact.label}?`, description: "This cannot be undone." }}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </PageBody>
  );
}
