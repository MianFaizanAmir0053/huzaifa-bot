import { ORDER_EVENTS_SHOWN } from "@/orders/admin-queries";
import { describeOrderEvent, formatEventTime, hasRebuiltSteps, type OrderEvent } from "@/orders/history";

// Everything that happened to the order, oldest first: each step, who took it and what changed.
export function OrderHistory({ events, more }: { events: OrderEvent[]; more: boolean }) {
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>;
  return (
    <div className="flex flex-col gap-4">
      {more ? <p className="text-sm text-muted-foreground">Showing the latest {ORDER_EVENTS_SHOWN} changes.</p> : null}
      <ol className="flex flex-col gap-4 border-l pl-5">
        {events.map((event) => {
          const { title, by, lines } = describeOrderEvent(event);
          return (
            <li key={event.id} className="relative flex flex-col gap-0.5">
              <span aria-hidden="true" className="absolute top-1.5 -left-[25.5px] size-2.5 rounded-full bg-muted-foreground ring-4 ring-card" />
              <p className="font-medium break-words">{title}</p>
              <p className="text-sm text-muted-foreground">
                <time dateTime={event.at}>{formatEventTime(event.at)}</time>
                {by ? <span className="break-all"> · {by}</span> : null}
              </p>
              {lines.map((line, index) => (
                <p key={index} className="text-sm break-words">
                  {line}
                </p>
              ))}
            </li>
          );
        })}
      </ol>
      {hasRebuiltSteps(events) ? <p className="text-xs text-muted-foreground">Steps from before the history was kept show only when they happened, not who did them.</p> : null}
    </div>
  );
}
