import Link from "next/link";
import { formatPrice } from "@/agent/compose";
import { WhatsAppIcon } from "@/app/(store)/_components/whatsapp-icon";
import type { ActionState } from "@/components/admin/form-status";
import { Disclosure } from "@/components/admin/disclosure";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPhone } from "@/lib/phone";
import { moment } from "@/lib/time-ago";
import { collectedOf, goesOut, parcelLabel, type AdminOrder } from "@/orders/admin-order";
import type { Piece } from "@/orders/admin-queries";
import { historyOf, type OrderEvent } from "@/orders/events";
import { labelOf } from "@/orders/labels";
import { moneyOf, nextFor, previewsOf, TYPED } from "@/orders/next";
import { chatLog, claimedPaid, courierCollects, MAX_TEAM_NOTE, proofTimes, receivedPkr, teamNote } from "@/orders/notes";
import { itemsTotal, missingDetails, orderTotal } from "@/orders/order";
import { withNewSize } from "@/orders/updates";
import { ConversationActionButton } from "../../conversations/action-button";
import { NoteForm } from "../../conversations/note-form";
import type { StepState } from "../actions";
import { CopyButton } from "./copy-button";
import { DetailsForm } from "./details-form";
import { OrderSteps } from "./order-steps";
import { SizeForm } from "./size-form";

export type OrderViewProps = {
  order: AdminOrder;
  events: readonly OrderEvent[];
  // For each piece, in the order's own order: what to look at first, the other sizes there are, and its photo.
  pieces: readonly (Piece & { photo: string | null })[];
  // Their payment screenshots, as links that stop working after a while.
  pictures: readonly { url: string; at: string }[];
  // The message with the account numbers, when they get it only once the team has found their size.
  accounts: string | null;
  // Their earlier orders with cash on delivery whose parcels came back.
  cameBack: readonly number[];
  actions: {
    move: (state: StepState, formData: FormData) => Promise<StepState>;
    changeSize: (state: StepState, formData: FormData) => Promise<StepState>;
    markAnswered: () => Promise<ActionState>;
    saveDetails: (state: ActionState, formData: FormData) => Promise<ActionState>;
    saveNote: (state: ActionState, formData: FormData) => Promise<ActionState>;
  };
};

const LINK = "font-medium text-foreground underline underline-offset-4 hover:text-signal";

export function OrderView({ order, events, pieces, pictures, accounts, cameBack, actions }: OrderViewProps) {
  const next = nextFor(order, cameBack);
  const label = labelOf(order);
  const { details, cod, conversationId, whatsapp } = order;
  const fromChat = chatLog(order);
  const missing = missingDetails(details);
  const fee = order.deliveryFeePkr;
  const received = receivedPkr(order);
  const inTheShop = !["shipped", "delivered", "cancelled"].includes(order.status);
  const hasChat = Boolean(order.chatId && conversationId);

  return (
    <PageBody>
      <PageHeader
        back={{ href: "/admin/orders", label: "Orders" }}
        title={`Order #${order.number}`}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Badge variant={label.variant}>{label.text}</Badge>
            <span>
              {order.customer}
              {details.city ? `, ${details.city}` : ""} · {moment(order.placedAt ?? order.createdAt)}
            </span>
          </span>
        }
        actions={
          <>
            {conversationId ? <LinkButton variant="secondary" href={`/admin/conversations/${conversationId}`}>Open chat</LinkButton> : null}
            {whatsapp ? (
              <AnchorButton variant="secondary" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon size={18} /> Open in WhatsApp
              </AnchorButton>
            ) : null}
          </>
        }
      />

      <section aria-labelledby="next-heading" className="grid items-start gap-x-10 gap-y-6 bg-card p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex max-w-[65ch] flex-col gap-2">
            <h2 id="next-heading" className="type-wide text-2xl leading-tight font-bold text-balance">{(next.wish ?? next).title}</h2>
            {next.wish ? (
              <>
                {next.wish.words ? <p className="break-words text-muted-foreground">“{next.wish.words}”</p> : null}
                {next.wish.help ? <p className="text-muted-foreground">{next.wish.help}</p> : null}
                <div className="mt-2 flex flex-wrap items-start gap-3">
                  {conversationId ? <LinkButton href={`/admin/conversations/${conversationId}`}>Answer in the chat</LinkButton> : null}
                  <ConversationActionButton action={actions.markAnswered} label="I have answered them" pendingLabel="Saving…" variant="secondary" />
                </div>
                <h3 className="mt-5 text-base font-semibold">If it stays as it is: {next.title}</h3>
              </>
            ) : null}
            {next.about.map((line) => (
              <p key={line} className="break-words text-muted-foreground">{line}</p>
            ))}
            {next.warning ? <p className="w-fit font-medium break-words text-signal light:px-1">{next.warning}</p> : null}
            {order.status === "shipped" && order.tracking ? (
              <p className="mt-1">
                Courier and tracking ID: <strong className="font-semibold break-words select-all">{order.tracking}</strong>
              </p>
            ) : null}
          </div>
          <OrderSteps
            action={actions.move}
            number={order.number}
            status={order.status}
            cod={cod}
            step={next.step}
            button={next.button}
            tracking={order.tracking}
            money={moneyOf(order)}
            previews={hasChat ? { ...previewsOf(order), bill: accounts ?? "" } : null}
            seen={order.updatedAt}
            quiet={next.wish !== null && conversationId !== null}
            paid={claimedPaid(order) || Boolean(received) || (!cod && order.confirmedAt !== null)}
            waiting={order.fingerprint !== null}
          />
        </div>
        <Pictures pictures={pictures} came={proofTimes(order, { failed: true }).length > 0} />
      </section>

      <div className="grid items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-10">
          <section aria-labelledby="pieces-heading" className="flex flex-col">
            <h2 id="pieces-heading" className="type-wide mb-3 text-lg font-bold">Pieces</h2>
            <ul className="border-t">
              {order.lines.map((line, index) => {
                const { hint = null, sizes = [], photo = null } = pieces[index] ?? {};
                return (
                  <li key={index} className="flex items-start gap-4 border-b py-4">
                    <span className="h-15 w-12 shrink-0 bg-muted">
                      {photo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- as in the product list: small, and only the admin loads it
                        <img src={photo} alt="" width={48} height={60} loading="lazy" className="size-full object-cover" />
                      ) : null}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      {line.productId ? (
                        <Link href={`/admin/products/${line.productId}`} prefetch={false} className="w-fit font-semibold break-words underline-offset-4 hover:underline">{line.name}</Link>
                      ) : (
                        <span className="font-semibold break-words">{line.name}</span>
                      )}
                      <span className="text-sm text-muted-foreground">
                        {line.size ? <span className="font-semibold text-foreground">Size {line.size}</span> : "One size"} · {line.sku}
                        {line.quantity > 1 ? ` · ${line.quantity} × ${formatPrice(line.pricePkr)}` : ""}
                      </span>
                      {hint ? <span className="mt-1 w-fit text-sm font-medium text-signal light:px-1">{hint}</span> : null}
                      {line.size && sizes.length ? (
                        <details className="group/size mt-1">
                          <summary className="flex min-h-6 w-fit cursor-pointer list-none items-center text-sm underline underline-offset-4 hover:text-signal [&::-webkit-details-marker]:hidden">Change the size</summary>
                          <div className="pt-4 pb-2">
                            <SizeForm action={actions.changeSize} piece={index} size={line.size} sizes={sizes} preview={hasChat ? withNewSize(order.number, line.name, TYPED, order.language) : null} seen={order.updatedAt} />
                          </div>
                        </details>
                      ) : null}
                    </span>
                    <span className="type-narrow shrink-0 text-base font-semibold">{formatPrice(line.pricePkr * line.quantity)}</span>
                  </li>
                );
              })}
            </ul>
            <dl className="type-narrow ml-auto grid w-full max-w-64 grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 pt-4 text-base [&>dd]:text-right [&>dt]:text-muted-foreground">
              <dt>Pieces</dt>
              <dd>{formatPrice(itemsTotal(order.lines))}</dd>
              <dt>Delivery</dt>
              <dd>{fee === null ? "Not set" : fee === 0 ? "Free" : formatPrice(fee)}</dd>
              <dt className="font-semibold text-foreground!">Total</dt>
              <dd className="font-semibold">{formatPrice(orderTotal(order))}</dd>
              {received ? (
                <>
                  <dt>Arrived</dt>
                  <dd>{formatPrice(received)}</dd>
                </>
              ) : null}
              {received && courierCollects(order) ? (
                <>
                  <dt>Courier collects</dt>
                  <dd>{collectedOf(order)}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section aria-labelledby="history-heading" className="flex flex-col gap-3">
            <h2 id="history-heading" className="type-wide text-lg font-bold">History</h2>
            <ol className="flex flex-col gap-3 text-sm">
              {historyOf(order, events).map((step, index) => (
                <li key={`${step.at}-${index}`} className="grid gap-x-6 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
                  <span className="type-narrow text-muted-foreground">{moment(step.at)}</span>
                  <span className="flex min-w-0 flex-col">
                    <span>{step.title}</span>
                    {step.lines.map((line) => (
                      <span key={line} className="break-words text-muted-foreground">{line}</span>
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card size="sm" role="region" aria-labelledby="send-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="send-heading">Send to</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <address className="flex flex-col gap-0.5 break-words not-italic">
                <strong className="font-semibold">{details.name ?? order.customer}</strong>
                {details.phone ? <a href={`tel:+${details.phone}`} className={`${LINK} w-fit`}>{formatPhone(details.phone)}</a> : null}
                {details.address ? <span>{details.address}</span> : null}
                {details.city ? <span>{details.city}</span> : null}
              </address>
              {missing.length && inTheShop ? <p className="w-fit font-medium text-signal light:px-1">Still missing: {missing.join(", ")}</p> : null}
              {details.note ? <p className="break-words text-muted-foreground">Their note: {details.note}</p> : null}
              {goesOut(order) && !missing.length ? <CopyButton label="Copy for the courier" text={parcelLabel(order)} /> : null}
            </CardContent>
            {inTheShop ? (
              <CardContent className="px-0">
                <Disclosure summary={missing.length ? "Write what is missing" : "Change this"}>
                  <DetailsForm
                    action={actions.saveDetails}
                    seen={order.updatedAt}
                    details={{ name: details.name ?? "", phone: details.phone ? formatPhone(details.phone) : "", address: details.address ?? "", city: details.city ?? "", note: details.note ?? "" }}
                  />
                </Disclosure>
              </CardContent>
            ) : null}
          </Card>

          {fromChat.length ? (
            <Card size="sm" role="region" aria-labelledby="chat-heading">
              <CardHeader>
                <CardTitle>
                  <h2 id="chat-heading">From the chat</h2>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2 break-words text-muted-foreground">
                  {fromChat.map((line) => <li key={line}>{line}</li>)}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <Card size="sm" role="region" aria-labelledby="note-heading">
            <CardHeader>
              <CardTitle>
                <h2 id="note-heading">Your note</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <NoteForm action={actions.saveNote} note={teamNote(order)} maxLength={MAX_TEAM_NOTE} />
            </CardContent>
          </Card>
        </div>
      </div>
    </PageBody>
  );
}

// `came`: a payment screenshot belongs to this order, whether or not it can be shown here.
function Pictures({ pictures, came }: { pictures: OrderViewProps["pictures"]; came: boolean }) {
  if (pictures.length) {
    return (
      <ul className="flex flex-wrap gap-3 lg:max-w-80 lg:justify-end">
        {pictures.map(({ url, at }) => (
          <li key={at}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL for a private picture */}
              <img src={url} alt={`Their payment screenshot from ${moment(at)}. Opens larger.`} className="max-h-80 w-auto max-w-full border object-contain" />
            </a>
          </li>
        ))}
      </ul>
    );
  }
  return came ? <p className="max-w-64 text-sm text-muted-foreground">Their screenshot is in the chat on the bot&apos;s phone. Pictures are kept here for 30 days.</p> : null;
}
