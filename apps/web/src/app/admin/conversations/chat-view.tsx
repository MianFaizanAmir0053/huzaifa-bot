import { ArrowLeft, UserRound } from "lucide-react";
import Link from "next/link";
import { BotSwitch, NoReplyNeeded } from "./bot-switch";
import { CustomerDetails } from "./customer-details";
import { ReplyBox } from "./reply-box";
import { WhatsAppIcon } from "@/app/(store)/_components/whatsapp-icon";
import type { ActionState } from "@/components/admin/form-status";
import { AnchorButton } from "@/components/admin/link-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { ConversationDetail, ConversationMessage } from "@/conversations/admin-queries";
import { quickReplies } from "@/conversations/quick-replies";
import type { Replied } from "@/conversations/reply";
import { byDay, clockOf, deliveryNote, isBotOn } from "@/conversations/status";
import { plainNote } from "@/lib/note-text";
import { timeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { totalOf, type AdminOrder } from "@/orders/admin-order";
import { labelOf } from "@/orders/labels";

const SPEAKER = { customer: null, agent: "Bot", human: "Team", system: null } as const;

// Theirs on the left, ours on the right. The team's words stand out from the bot's.
function Message({ message, first, now }: { message: ConversationMessage; first: boolean; now: Date }) {
  const delivery = deliveryNote(message.deliveryState, message.occurredAt, now);
  if (message.source === "system") {
    return (
      <li className="self-center text-center text-xs text-muted-foreground">
        <details className="max-w-md">
          <summary className="cursor-pointer">Alert to the shop&apos;s phone, {clockOf(message.occurredAt)}{delivery ? <span className={cn(delivery.bad && "text-destructive")}> · {delivery.text}</span> : null}</summary>
          <p className="mt-2 border p-3 text-left text-sm break-words whitespace-pre-wrap">{message.text}</p>
        </details>
      </li>
    );
  }
  const ours = message.direction === "outbound";
  const speaker = SPEAKER[message.source];
  return (
    <li className={cn("flex max-w-[85%] flex-col gap-1 sm:max-w-[75%]", ours ? "items-end self-end" : "items-start self-start", first && "mt-3")}>
      {first && speaker ? <span className="text-xs font-medium text-muted-foreground">{speaker}</span> : null}
      {message.imageUrl ? (
        <a href={message.imageUrl} target="_blank" rel="noopener noreferrer" title="Open the full picture">
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL for a private customer photo */}
          <img src={message.imageUrl} alt={message.label?.startsWith("video") ? "Moments of the customer's video" : "Photo sent by the customer"} loading="lazy" className="max-h-72 w-auto max-w-full object-contain" />
        </a>
      ) : null}
      {message.text ? (
        <span dir="auto" className={cn("max-w-full px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap", !ours ? "bg-secondary" : message.source === "human" ? "bg-foreground text-background" : "bg-card")}>{message.text}</span>
      ) : null}
      {message.unopened ? <span className="max-w-full border px-3.5 py-2.5 text-sm text-muted-foreground">{message.unopened}</span> : null}
      <span className="text-xs text-muted-foreground">
        {clockOf(message.occurredAt)}
        {message.label ? ` · ${message.label}` : null}
        {delivery ? <span className={cn(delivery.bad && "font-medium text-destructive")}> · {delivery.text}</span> : null}
      </span>
    </li>
  );
}

type Props = {
  conversation: ConversationDetail;
  orders: AdminOrder[];
  // Back to the tab they came from.
  backTo: string;
  setBot: (on: boolean) => Promise<ActionState>;
  reply: (text: string) => Promise<Replied>;
  now?: Date;
};

export function ChatView({ conversation, orders, backTo, setBot, reply, now = new Date() }: Props) {
  const { contact, group } = conversation;
  const botOn = isBotOn(conversation.state);
  const request = conversation.handoffs.find((handoff) => !handoff.resolved_at && !handoff.accepted_at);
  const order = orders[0];
  const note = plainNote(conversation.internalNote);
  return (
    <section aria-labelledby="chat-heading" className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-3 md:px-6">
        <Link href={backTo} aria-label="Back to all chats" className="-ml-2 flex size-10 items-center justify-center hover:bg-accent lg:hidden">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 id="chat-heading" className="type-wide truncate text-lg leading-tight font-bold">{contact.label}</h2>
          {contact.phone && contact.label !== `+${contact.phone}` ? <p className="truncate text-sm text-muted-foreground">+{contact.phone}</p> : null}
        </div>
        <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
          <BotSwitch on={botOn} waiting={group === "reply"} action={setBot} />
          <div className="flex items-center gap-2 sm:ml-2">
            {contact.phone ? (
              <AnchorButton variant="secondary" className="max-sm:px-3" href={`https://wa.me/${contact.phone}`} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon size={18} /> WhatsApp
              </AnchorButton>
            ) : null}
            <Sheet>
              <SheetTrigger render={<Button variant="secondary" className="max-sm:px-3" />}>
                <UserRound aria-hidden="true" /> Customer
              </SheetTrigger>
              <SheetContent className="overflow-y-auto data-[side=right]:w-[min(26rem,100vw)] data-[side=right]:sm:max-w-none">
                <SheetHeader className="px-5 pt-5 pr-14 pb-0">
                  <SheetTitle className="break-words">{contact.label}</SheetTitle>
                </SheetHeader>
                <CustomerDetails conversation={conversation} orders={orders} />
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <div className="flex shrink-0 flex-col divide-y border-b text-sm empty:hidden">
        {group === "reply" ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-primary px-4 py-2.5 font-medium text-primary-foreground md:px-6">
            <strong className="font-bold">Needs your reply</strong>
            <span className="min-w-0 flex-1 break-words max-sm:basis-full">{request ? `${request.reason} (${timeAgo(request.requested_at, now.getTime())})` : botOn ? "They asked for a person." : "They wrote again, and the bot is off."}</span>
            {botOn ? <NoReplyNeeded action={setBot} /> : null}
          </div>
        ) : null}
        {conversation.waitsForAi ? (
          <p className="bg-secondary px-4 py-2.5 md:px-6"><strong className="font-semibold">Waits for the AI.</strong> Gemini has reached its limit or is overloaded. The bot answers when it works again. If you reply first, it leaves this chat to you.</p>
        ) : null}
        {group === "off" ? <p className="px-4 py-2.5 text-muted-foreground md:px-6">The bot is off here, so only you answer. Turn it on when you&apos;re done.</p> : null}
        {request?.notification_error ? <p className="px-4 py-2.5 text-destructive md:px-6">The alert about this customer didn&apos;t reach the shop&apos;s phone. Check the WhatsApp page.</p> : null}
        {order ? (
          <Link href={`/admin/orders/${order.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-card focus-visible:-outline-offset-2 md:px-6">
            <strong className="font-semibold underline underline-offset-4">Order #{order.number}</strong>
            <span className="text-muted-foreground">{totalOf(order)}</span>
            <Badge variant={labelOf(order).variant}>{labelOf(order).text}</Badge>
            {orders.length > 1 ? <span className="text-muted-foreground">and {orders.length - 1} more</span> : null}
          </Link>
        ) : null}
        {note ? <p className="line-clamp-2 px-4 py-2.5 break-words md:px-6"><strong className="font-semibold">Note:</strong> {note}</p> : null}
      </div>

      {/* flex-col-reverse on the scrolling box: it opens at the newest message, like WhatsApp. */}
      <div tabIndex={0} role="region" aria-label="Messages" className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto px-4 py-4 focus-visible:-outline-offset-2 md:px-6">
        {/* The space above a short chat; a margin there would be cut off in a long one. */}
        <div className="flex flex-col gap-4">
          {conversation.messages.length ? null : <p className="text-center text-sm text-muted-foreground">No messages yet.</p>}
          {byDay(conversation.messages, now).map(({ day, messages }) => (
            <section key={day} aria-label={day} className="flex flex-col gap-1">
              <h3 className="self-center text-xs font-medium text-muted-foreground">{day}</h3>
              <ol className="flex flex-col gap-2">
                {messages.map((message, index) => <Message key={message.id} message={message} first={messages[index - 1]?.source !== message.source} now={now} />)}
              </ol>
            </section>
          ))}
        </div>
      </div>

      <ReplyBox key={conversation.id} chatId={conversation.id} name={contact.label} botOn={botOn} ready={quickReplies(contact.preferred_language)} action={reply} />
    </section>
  );
}
