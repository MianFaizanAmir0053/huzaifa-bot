import { ArrowRight, Check, CircleAlert } from "lucide-react";
import Link from "next/link";
import { AutoRefresh } from "./_components/auto-refresh";
import { CandelaLine } from "@/components/admin/candela-status";
import { LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatPrice } from "@/agent/compose";
import { requireAdmin } from "@/auth/admin";
import { loadOverview, type Overview } from "@/dashboard/queries";
import { timeAgo } from "@/lib/time-ago";
import { loadCandelaStatus } from "@/pos/load-status";
import type { PosState } from "@/pos/store";
import { karachiTime } from "@/shop/settings";

type Fact = { value: string; text: string; href?: string };
type Check = { done: boolean; label: string; detail: string; href?: string; action?: string };

const shown = (value: number | null | undefined) => (value === null || value === undefined ? "—" : String(value));

// What waits for the owner, the most pressing first. The first with a count is the yellow block, the rest are lines.
function waitingFor({ orders, needsPerson }: Overview): (Fact & { count: number })[] {
  const line = (count: number | null | undefined, one: string, many: string, href: string) => ({ count: count ?? 0, value: shown(count), text: count === 1 ? one : many, href });
  return [
    line(orders?.new, "order to check", "orders to check", "/admin/orders"),
    line(needsPerson, "customer waiting for you", "customers waiting for you", "/admin/conversations"),
    ...(orders?.send ? [line(orders.send, "parcel to send", "parcels to send", "/admin/orders?tab=send")] : []),
  ];
}

// Read as one line each: "14 messages from customers today".
function facts(overview: Overview): Fact[] {
  const { bot, messagesToday } = overview;
  const written = bot?.replies ? `, ${Math.round((bot.byAi / bot.replies) * 100)}% written by AI${bot.medianMs ? `, usually in ${(bot.medianMs / 1_000).toFixed(1)} seconds` : ""}` : "";
  return [
    { value: shown(messagesToday), text: `message${messagesToday === 1 ? "" : "s"} from customers today`, href: "/admin/conversations?view=all" },
    { value: shown(bot?.replies), text: `bot repl${bot?.replies === 1 ? "y" : "ies"} in the last 24 hours${written}` },
  ];
}

// What Candela has that the website doesn't. Whether it is connected stands at the top of the page.
function candelaChecks(pos: PosState): Check[] {
  const href = "/admin/candela";
  if (!pos.ready || !pos.heardAt) return [];
  const { unmatched, stockDiffers, priceDiffers } = pos.lists;
  const differing = stockDiffers.count + priceDiffers.count;
  return [
    ...(unmatched.inStock ? [{ done: false, label: `${unmatched.inStock} product${unmatched.inStock === 1 ? "" : "s"} in stock not on the website`, detail: "New stock goes online by itself, but these need you: no price in Candela, for example.", href, action: "See which" }] : []),
    ...(differing ? [{ done: false, label: `${differing} difference${differing === 1 ? "" : "s"} from Candela`, detail: "Stock or prices that only you can put right.", href: `${href}?list=${stockDiffers.count ? "stock" : "price"}`, action: "See which" }] : []),
  ];
}

// What still stands between the shop and good WhatsApp sales, most important first.
function checklist(overview: Overview): Check[] {
  const { catalog, shop, meaningSearch, photoSearch, pos, whatsapp } = overview;
  const checks: Check[] = [];
  checks.push(
    overview.whatsappElsewhere
      ? { done: true, label: "WhatsApp runs on your PC", detail: "Whether it's connected shows only on the PC where the bot runs, at localhost:3000/admin/whatsapp." }
      : whatsapp?.state === "ready"
        ? { done: true, label: "WhatsApp connected", detail: `${whatsapp.phoneNumber ? `+${whatsapp.phoneNumber}` : "Linked"}${whatsapp.updatedAt ? ` · status checked ${timeAgo(whatsapp.updatedAt)}` : ""}` }
        : { done: false, label: "WhatsApp not connected", detail: overview.whatsappProblem ?? `Now: ${whatsapp?.state ?? "unknown"}. Customers get no replies.`, href: "/admin/whatsapp", action: "Open WhatsApp" },
  );
  if (pos) checks.push(...candelaChecks(pos));
  if (catalog) {
    checks.push({
      done: catalog.active >= 5,
      label: `${catalog.active} product${catalog.active === 1 ? "" : "s"} for sale`,
      detail: catalog.active >= 5 ? "Customers can browse a real choice." : "With this few items the bot keeps offering the same thing. Add your stock and publish it.",
      href: "/admin/products/new",
      action: "Add product",
    });
    if (catalog.drafts) checks.push({ done: false, label: `${catalog.drafts} draft${catalog.drafts === 1 ? "" : "s"} not published`, detail: "Drafts are invisible to customers until you publish them.", href: "/admin/products", action: "Review drafts" });
    if (catalog.active) {
      checks.push({
        done: catalog.withoutPhoto === 0,
        label: catalog.withoutPhoto ? `${catalog.withoutPhoto} product${catalog.withoutPhoto === 1 ? "" : "s"} without a photo` : "Every product has a photo",
        detail: catalog.withoutPhoto ? "Customers see a drawing or a sample picture instead, and can't find these by sending a photo." : "Cards go out with photos.",
        href: "/admin/products",
        action: "Add photos",
      });
      if (catalog.soldOut) checks.push({ done: false, label: `${catalog.soldOut} product${catalog.soldOut === 1 ? "" : "s"} sold out in every size`, detail: pos?.ready && pos.heardAt ? "New pieces in Candela put them back on sale by themselves. Archive only what you won't sell again." : "Update stock or archive them so the bot doesn't keep apologising.", href: "/admin/products", action: pos?.ready && pos.heardAt ? "See products" : "Update stock" });
    }
  }
  if (shop) {
    const missing = [!shop.delivery && "delivery", !shop.payment && "payment", !shop.returns && "returns"].filter(Boolean);
    checks.push({
      done: missing.length === 0,
      label: missing.length ? `Shop info missing: ${missing.join(", ")}` : "Delivery, payment and returns filled in",
      detail: missing.length ? "Until then the bot says a team member will confirm, and buyers wait for you." : "The bot answers these itself.",
      href: "/admin/shop",
      action: "Shop info",
    });
    const fee = shop.deliveryFeePkr;
    checks.push({
      done: fee !== null,
      label: fee === null ? "No delivery charge set" : fee === 0 ? "Delivery is free" : `Delivery charge ${formatPrice(fee)}`,
      detail: fee === null ? "The website shows your delivery text but no charge." : "The website shows it and the bot quotes it.",
      href: "/admin/shop",
      action: "Set charge",
    });
    const exampleLines = shop.exampleChats.split("\n").filter((line) => line.trim()).length;
    checks.push({
      done: exampleLines >= 20,
      label: exampleLines ? `${exampleLines} lines of example chats` : "No example chats yet",
      detail: "20–30 real exchanges are the fastest way for the bot to sound like you.",
      href: "/admin/shop",
      action: "Add examples",
    });
  }
  if (meaningSearch) {
    checks.push(
      !meaningSearch.available
        ? { done: false, label: "Meaning search is off", detail: "Apply 202609290004_product_embeddings.sql in the Supabase SQL Editor." }
        : { done: meaningSearch.indexed >= meaningSearch.total, label: `Meaning search: ${meaningSearch.indexed} of ${meaningSearch.total} products indexed`, detail: "Finds items by other names (chadar, burqa…).", href: "/admin/products", action: "Update index" },
    );
  }
  if (photoSearch) {
    checks.push(
      !photoSearch.available
        ? { done: false, label: "Photo search is off", detail: "Apply 202610060002_product_image_embeddings.sql in the Supabase SQL Editor." }
        : { done: photoSearch.indexed >= photoSearch.total, label: `Photo search: ${photoSearch.indexed} of ${photoSearch.total} photos indexed`, detail: "Finds the product in a customer's screenshot or photo.", href: "/admin/products", action: "Update index" },
    );
  }
  return checks;
}

export default async function AdminHome() {
  await requireAdmin();
  const [overview, candela] = await Promise.all([loadOverview(), loadCandelaStatus().catch(() => null)]);
  const checks = checklist(overview);
  const todo = checks.filter((check) => !check.done);
  const done = checks.filter((check) => check.done);
  const waiting = waitingFor(overview);
  const first = waiting.find(({ count }) => count > 0);
  const now = karachiTime(new Date());
  const rulesHeavy = overview.bot && overview.bot.replies >= 5 && overview.bot.rules / overview.bot.replies > 0.3;

  return (
    <PageBody>
      <AutoRefresh intervalMs={30_000} />
      <PageHeader title="Today" description={`Pakistan time ${now.label.slice(4)} · updates every 30 seconds`} />
      {candela ? <CandelaLine status={candela} /> : null}

      <section aria-label="At a glance" className="flex flex-col">
        {first ? (
          <Link href={first.href!} className="group mb-3 flex items-center gap-4 bg-primary p-4 text-primary-foreground transition-colors hover:bg-primary-hover sm:px-6 sm:py-5">
            <strong className="type-narrow text-5xl leading-none font-bold">{first.value}</strong>
            <span className="type-wide min-w-0 flex-1 text-lg leading-tight font-bold sm:text-xl">{first.text}</span>
            <ArrowRight className="size-6 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
        ) : null}
        {[...waiting.filter((fact) => fact !== first), ...facts(overview)].map((fact) => {
          const line = (
            <>
              <strong className="type-narrow w-16 shrink-0 text-3xl leading-none font-bold">{fact.value}</strong>
              <span className="min-w-0 flex-1">{fact.text}</span>
            </>
          );
          const className = "flex min-h-16 items-center gap-2 border-b py-3";
          return fact.href ? (
            <Link key={fact.text} href={fact.href} className={`${className} group`}>
              {line}
              <ArrowRight className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden="true" />
            </Link>
          ) : (
            <p key={fact.text} className={className}>{line}</p>
          );
        })}
      </section>

      {overview.waitForAi ? (
        <Alert>
          <CircleAlert />
          <AlertTitle>{overview.waitForAi === 1 ? "1 customer waits for the AI" : `${overview.waitForAi} customers wait for the AI`}</AlertTitle>
          <AlertDescription>
            Gemini has reached its limit or is overloaded. The bot answers them when it works again, or you reply yourself in <Link href="/admin/conversations?view=on">Conversations</Link>.
          </AlertDescription>
        </Alert>
      ) : null}

      {rulesHeavy ? (
        <Alert>
          <CircleAlert />
          <AlertTitle>Many replies came from the keyword rules</AlertTitle>
          <AlertDescription>Gemini keys may be out of quota or its models overloaded. See the runbook, “AI errors”.</AlertDescription>
        </Alert>
      ) : null}

      {todo.length ? (
        <section aria-labelledby="todo-heading" className="mt-4 flex flex-col">
          <h2 id="todo-heading" className="type-wide text-2xl font-bold">
            To do <span className="type-narrow text-muted-foreground">{todo.length}</span>
          </h2>
          <p className="mt-1 mb-3 text-muted-foreground">What still stands between the shop and good sales, most important first.</p>
          <ul>
            {todo.map((check, index) => (
              <li key={check.label} className="flex flex-col items-start gap-x-8 gap-y-3 border-t py-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <strong className="font-semibold">{check.label}</strong>
                  <span className="max-w-[65ch] text-sm text-muted-foreground">{check.detail}</span>
                </div>
                {/* Yellow marks the one thing to do next: what waits above, or else the first of these. */}
                {check.href ? <LinkButton href={check.href} variant={index === 0 && !first ? "default" : "secondary"}>{check.action ?? "Open"}</LinkButton> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {done.length ? (
        <section aria-labelledby="done-heading" className="mt-4 flex flex-col gap-3">
          <h2 id="done-heading" className="type-wide text-lg font-bold">{todo.length ? "Done" : "Ready to sell"}</h2>
          <ul className="flex flex-col gap-3 text-sm">
            {done.map((check) => (
              <li key={check.label} className="flex items-start gap-3">
                <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>
                  {check.label}
                  <span className="block text-muted-foreground">{check.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PageBody>
  );
}
