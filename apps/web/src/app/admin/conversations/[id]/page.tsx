import { AlertTriangle, Bot, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "../../_components/auto-refresh";
import { deleteCustomerData, resumeBot, saveInternalNote, setLeadStatus } from "../actions";
import { ConversationActionButton } from "../action-button";
import { NoteForm } from "../note-form";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getConversation } from "@/conversations/admin-queries";
import { ORDER_STATUS_LABELS, listConversationOrders } from "@/orders/admin-queries";
import { cn } from "@/lib/utils";

const stateText = {
  bot_active: "The bot is answering this customer.",
  handoff_requested: "Waiting for a person.",
  human_active: "Paused. You are handling this chat in WhatsApp.",
} as const;
const stateLabels = { bot_active: "Bot", handoff_requested: "Waiting", human_active: "Human" } as const;
const stateVariants = { bot_active: "outline", handoff_requested: "default", human_active: "secondary" } as const;
const leadVariants = { new: "default", contacted: "secondary", closed: "outline" } as const;

const sourceLabel = { customer: "Customer", agent: "Bot", human: "You", system: "System" } as const;
const languageLabel: Record<string, string> = { en: "English", ur: "Urdu", roman_ur: "Roman Urdu" };
const LINK = "font-medium text-foreground underline-offset-4 hover:underline";

function formatTime(iso: string) {
  return new Date(iso).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [conversation, orders] = await Promise.all([getConversation(id), listConversationOrders(id)]);
  if (!conversation) notFound();

  const { contact, lead } = conversation;
  const openHandoff = conversation.handoffs.find((handoff) => !handoff.resolved_at);
  const paused = conversation.state !== "bot_active";

  return (
    <PageBody>
      <AutoRefresh />
      <PageHeader
        title={contact.label}
        actions={
          contact.phone ? (
            <AnchorButton href={`https://wa.me/${contact.phone}`} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" /> Open in WhatsApp
            </AnchorButton>
          ) : undefined
        }
      />

      <Card role="region" aria-labelledby="bot-heading" className={cn(paused && "bg-muted/40 ring-2 ring-primary/30")}>
        <CardHeader>
          <CardTitle>
            <h2 id="bot-heading" className="flex items-center gap-2">
              <Bot className="size-4" aria-hidden="true" /> Bot status
            </h2>
          </CardTitle>
          <CardAction>
            <Badge variant={stateVariants[conversation.state]}>{stateLabels[conversation.state]}</Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p>{stateText[conversation.state]}</p>
          {openHandoff ? (
            <p className="text-muted-foreground">
              Asked for a person on {formatTime(openHandoff.requested_at)}. Reason: {openHandoff.reason}
            </p>
          ) : null}
          {openHandoff?.notification_error ? (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>
                The alert to your support number did not send ({openHandoff.notification_error}). Check the WhatsApp connection.
              </AlertDescription>
            </Alert>
          ) : null}
          {paused ? (
            <ConversationActionButton
              action={resumeBot.bind(null, conversation.id)}
              label="Resume bot"
              pendingLabel="Resuming…"
              confirm={{ title: "Hand this chat back to the bot?" }}
            />
          ) : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card role="region" aria-labelledby="customer-heading">
          <CardHeader>
            <CardTitle>
              <h2 id="customer-heading">Customer</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 [&>dd]:break-words [&>dt]:text-muted-foreground">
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
              <dt>Last product shown</dt>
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

        <Card role="region" aria-labelledby="lead-heading">
          <CardHeader>
            <CardTitle>
              <h2 id="lead-heading">Lead</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {lead ? (
              <>
                <p className="flex items-center gap-2">
                  Status: <Badge variant={leadVariants[lead.status]}>{lead.status}</Badge>
                </p>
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
                      <ConversationActionButton key={status} action={setLeadStatus.bind(null, conversation.id, lead.id, status)} label={`Mark ${status}`} variant="outline" />
                    ))}
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">A lead is created when the customer asks for a person.</p>
            )}
            {orders.length ? (
              <p className="text-muted-foreground">
                Orders:{" "}
                {orders.map((order, index) => (
                  <span key={order.id}>
                    {index ? ", " : ""}
                    <Link href={`/admin/orders/${order.id}`} className={LINK}>
                      #{order.number}
                    </Link>{" "}
                    ({ORDER_STATUS_LABELS[order.status].toLowerCase()})
                  </span>
                ))}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card role="region" aria-labelledby="note-heading">
        <CardHeader>
          <CardTitle>
            <h2 id="note-heading">Internal note</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <NoteForm key={conversation.internalNote ?? ""} action={saveInternalNote.bind(null, conversation.id)} note={conversation.internalNote} />
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="privacy-heading">
        <CardHeader>
          <CardTitle>
            <h2 id="privacy-heading">Privacy</h2>
          </CardTitle>
          <CardDescription>
            Customer photos are deleted automatically after 30 days. If this customer asks you to delete their data, this removes their
            contact details, messages, photos and lead permanently.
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

      <Card role="region" aria-labelledby="messages-heading">
        <CardHeader>
          <CardTitle>
            <h2 id="messages-heading">Messages</h2>
          </CardTitle>
          <CardDescription>Messages you type in this chat on WhatsApp show up here as &quot;You&quot;.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {conversation.failedDeliveries ? (
            <Alert variant="destructive" role={undefined}>
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>{conversation.failedDeliveries} bot message(s) failed to send.</AlertDescription>
            </Alert>
          ) : null}
          <ol className="flex flex-col gap-3">
            {conversation.messages.map((message) => {
              const outbound = message.direction === "outbound";
              return (
                <li
                  key={message.id}
                  className={cn(
                    "flex max-w-[85%] flex-col gap-1 rounded-2xl px-3 py-2 sm:max-w-[70%]",
                    outbound ? "self-end rounded-br-sm bg-primary/10" : "self-start rounded-bl-sm bg-muted",
                  )}
                >
                  <span className={cn("text-xs text-muted-foreground", outbound && "text-right")}>
                    {sourceLabel[message.source]} · {formatTime(message.occurredAt)}
                    {message.deliveryState === "failed" ? <strong className="font-medium text-destructive"> · not delivered</strong> : null}
                    {message.deliveryState === "pending" ? <span> · sending</span> : null}
                  </span>
                  {message.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL for a private customer photo
                    <img src={message.imageUrl} alt="Photo sent by the customer" loading="lazy" className="max-h-72 w-auto max-w-full rounded-lg object-contain" />
                  ) : null}
                  {message.text ? <span className="text-sm break-words whitespace-pre-wrap">{message.text}</span> : null}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>
    </PageBody>
  );
}
