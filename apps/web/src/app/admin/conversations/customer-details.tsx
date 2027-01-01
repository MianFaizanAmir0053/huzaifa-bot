import Link from "next/link";
import { ConversationActionButton } from "./action-button";
import { deleteCustomerData, saveInternalNote, setLeadStatus } from "./actions";
import { NoteForm } from "./note-form";
import { Badge } from "@/components/ui/badge";
import type { ConversationDetail, LeadStatus } from "@/conversations/admin-queries";
import { moment } from "@/lib/time-ago";
import { totalOf, type AdminOrder } from "@/orders/admin-order";
import { labelOf } from "@/orders/labels";

const LANGUAGE: Record<string, string> = { en: "English", ur: "Urdu", roman_ur: "Roman Urdu" };
const FOLLOW_UP: Record<LeadStatus, { is: string; set: string }> = {
  new: { is: "To do", set: "Mark to do" },
  contacted: { is: "Contacted", set: "Mark contacted" },
  closed: { is: "Done", set: "Mark done" },
};
const LINK = "font-medium text-foreground underline underline-offset-4 hover:text-signal";

function Part({ id, title, children, aside }: { id: string; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t px-5 py-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id={id} className="type-wide text-base font-bold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

// Everything about the customer beside the chat itself: who they are, what they ordered, the team's note, and deleting it all.
export function CustomerDetails({ conversation, orders }: { conversation: ConversationDetail; orders: AdminOrder[] }) {
  const { contact, lead, activeProduct } = conversation;
  const pieces = new Map([...(activeProduct ? [activeProduct] : []), ...(lead?.interestedProducts ?? [])].map((product) => [product.id, product]));
  const facts: [string, React.ReactNode][] = [
    ["Number", contact.phone ? `+${contact.phone}` : null],
    ["Name they gave", contact.customer_name ?? lead?.customer_name],
    ["WhatsApp name", contact.display_name],
    ["Location", contact.location ?? lead?.location],
    ["Language", contact.preferred_language ? LANGUAGE[contact.preferred_language] : null],
  ];
  return (
    <div className="flex flex-col">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 px-5 pb-5 [&>dd]:break-words [&>dt]:text-muted-foreground">
        {facts.flatMap(([name, value]) => (value ? [<dt key={name}>{name}</dt>, <dd key={`${name} is`}>{value}</dd>] : []))}
      </dl>

      <Part id="orders-heading" title="Orders">
        {orders.length ? (
          <ul className="flex flex-col gap-3">
            {orders.map((order) => {
              const label = labelOf(order);
              return (
                <li key={order.id} className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col">
                    <Link href={`/admin/orders/${order.id}`} className={`${LINK} w-fit`}>Order #{order.number}</Link>
                    <span className="text-muted-foreground">{totalOf(order)} · {moment(order.placedAt ?? order.createdAt)}</span>
                  </span>
                  <Badge variant={label.variant}>{label.text}</Badge>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground">No orders yet.</p>
        )}
      </Part>

      {pieces.size ? (
        <Part id="pieces-heading" title="Asked about">
          <ul className="flex flex-col gap-2">
            {[...pieces.values()].map((piece) => <li key={piece.id}><Link href={`/admin/products/${piece.id}`} className={LINK}>{piece.name}</Link></li>)}
          </ul>
        </Part>
      ) : null}

      <Part id="note-heading" title="Note for the team">
        <NoteForm action={saveInternalNote.bind(null, conversation.id)} note={conversation.internalNote} />
      </Part>

      {lead ? (
        <Part id="follow-up-heading" title="Follow-up" aside={<Badge variant={lead.status === "new" ? "secondary" : "outline"}>{FOLLOW_UP[lead.status].is}</Badge>}>
          <div className="flex flex-wrap items-start gap-2">
            {(Object.keys(FOLLOW_UP) as LeadStatus[])
              .filter((status) => status !== lead.status)
              .map((status) => <ConversationActionButton key={status} action={setLeadStatus.bind(null, conversation.id, lead.id, status)} label={FOLLOW_UP[status].set} variant="secondary" />)}
          </div>
        </Part>
      ) : null}

      <Part id="privacy-heading" title="Delete customer">
        <p className="text-muted-foreground">Only when the customer asks for it. Removes their details, messages, photos and orders for good. Photos go by themselves after 30 days.</p>
        <ConversationActionButton
          action={deleteCustomerData.bind(null, conversation.id)}
          label="Delete customer data"
          pendingLabel="Deleting…"
          variant="destructive"
          confirm={{ title: `Permanently delete everything stored about ${contact.label}?`, description: "This cannot be undone." }}
        />
      </Part>
    </div>
  );
}
