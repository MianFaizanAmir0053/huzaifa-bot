import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { paginate, type RawParams } from "@/catalog/admin/product-list";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getPosSecret } from "@/config/env";
import { siteOrigin } from "@/lib/site-origin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { isQuiet, parsePosParams } from "@/pos/overview";
import { POS_MIGRATION, readPosState, type PosReportLists } from "@/pos/store";
import { formatRs } from "@/storefront/types";
import { AutoRefresh } from "../_components/auto-refresh";
import { NavTab, NavTabs } from "../_components/nav-link";
import { ActionButton } from "../products/_components/action-button";
import { Pagination } from "../products/_components/pagination";
import { addFromCandela } from "./actions";

export const metadata: Metadata = { title: "Candela" };

const PATH = "/admin/candela";
const MOMENT = new Intl.DateTimeFormat("en-PK", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });

const count = (value: number, noun: string) => `${value.toLocaleString("en-PK")} ${noun}${value === 1 ? "" : "s"}`;

export default async function CandelaPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parsePosParams(await searchParams);
  const state = await readPosState(await createSupabaseServerClient(), null);
  if (!state.ready || !state.heardAt) {
    return (
      <PageBody>
        <AutoRefresh intervalMs={30_000} />
        <PageHeader title="Candela" description="Once it is connected, stock, prices and new products come from Candela on the shop PC by themselves." />
        <Setup migrated={state.ready} />
      </PageBody>
    );
  }

  return (
    <PageBody>
      <AutoRefresh intervalMs={30_000} />
      <PageHeader title="Candela" description="Stock, prices and new products come from Candela on the shop PC. Change stock and prices there: what you type here is replaced at the next sync." />
      <Connection heardAt={state.heardAt} changedAt={state.changedAt} items={state.lists.items} />
      <Lists lists={state.lists} {...params} />
    </PageBody>
  );
}

function Status({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <h2 className="type-wide flex items-center gap-3 text-2xl leading-tight font-bold">
      <span className={cn("size-3 shrink-0 rounded-full", on ? "bg-foreground" : "bg-muted-foreground")} aria-hidden="true" />
      {children}
    </h2>
  );
}

const Code = ({ children }: { children: React.ReactNode }) => <code className="bg-muted px-1.5 py-0.5 font-mono text-xs break-words text-foreground">{children}</code>;

function Connection({ heardAt, changedAt, items }: { heardAt: string; changedAt: string | null; items: number }) {
  const facts = `${changedAt ? `Last change ${timeAgo(changedAt)}. ` : ""}${count(items, "item")} in Candela.`;
  if (!isQuiet(heardAt)) {
    return (
      <section aria-label="Connection" className="flex flex-col gap-2 border-t pt-6">
        <Status on>Connected</Status>
        <p className="text-muted-foreground">Last sync {timeAgo(heardAt)}. {facts}</p>
      </section>
    );
  }
  return (
    <section aria-label="Connection" className="flex flex-col gap-2 border-t pt-6">
      <Status on={false}>Last sync {timeAgo(heardAt)}</Status>
      <p className="max-w-[65ch] text-muted-foreground">{MOMENT.format(new Date(heardAt))}. The website keeps the stock and prices from then. {facts}</p>
      <p className="max-w-[65ch] text-muted-foreground">
        This is normal while the shop PC is off. If it is on, press Windows + R there, type <Code>%LOCALAPPDATA%\candela-sync\log.txt</Code> and press Enter: the last lines
        say what is wrong.
      </p>
    </section>
  );
}

// Before the first report: what is still missing, in the order to do it.
async function Setup({ migrated }: { migrated: boolean }) {
  const address = await siteOrigin();
  // Of no use on another PC.
  const onlyHere = /^https?:\/\/(localhost|127\.|\[::1\])/.test(address);
  let hasKey = true;
  try {
    getPosSecret();
  } catch {
    hasKey = false;
  }
  const steps = [
    { done: migrated, text: <>Apply <Code>{POS_MIGRATION}</Code> in the Supabase SQL Editor.</> },
    { done: hasKey, text: <>Set a key for the website, <Code>POS_SYNC_SECRET</Code>, and restart it.</> },
    {
      done: !onlyHere,
      text: onlyHere ? (
        <>Give the website an address that the PC with Candela can reach: online, or in the same network. <Code>{address}</Code> only works on this computer.</>
      ) : (
        <>The website&apos;s address is <Code>{address}</Code></>
      ),
    },
    { done: false, text: <>On the PC with Candela, open <Code>install.cmd</Code>. It asks for that address and the key.</> },
  ];
  return (
    <section aria-label="Connection" className="flex flex-col gap-5 border-t pt-6">
      <Status on={false}>Not connected yet</Status>
      <ol className="flex max-w-[65ch] flex-col gap-3">
        {steps.map((step, index) => (
          <li key={index} className={cn("flex items-start gap-3", step.done && "text-muted-foreground")}>
            <span className="type-narrow flex h-6 w-5 shrink-0 items-center font-bold">
              {step.done ? <Check className="size-4" aria-label="Done" /> : `${index + 1}.`}
            </span>
            <span>{step.text}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">The guide is in docs/runbook.md, section 7.</p>
    </section>
  );
}

type Row = { code: string; name: string; productId?: string; figures: React.ReactNode[] };
type List = { tab: string; total: number; explanation: string; columns: string[]; rows: Row[]; nothing: string; canAdd?: boolean };

const pieces = (value: number) => value.toLocaleString("en-PK");
const price = (value: number | null) => (value === null ? "No price" : formatRs(value));

function describe({ unmatched, stockDiffers, priceDiffers }: PosReportLists): Record<ReturnType<typeof parsePosParams>["list"], List> {
  const soldOut = unmatched.count - unmatched.inStock;
  return {
    new: {
      tab: "Missing",
      total: unmatched.inStock,
      explanation: `New stock in Candela goes on the website by itself, but these need you: Candela has no name or price for them, or a product here has the code and its sizes follow other codes. Once Candela has the price, they go online by themselves. Add makes a draft for you to complete.${
        soldOut ? ` ${count(soldOut, "more code")} ${soldOut === 1 ? "isn't" : "aren't"} here because Candela has none in stock. New pieces bring them online.` : ""
      }`,
      columns: ["In stock", "Price"],
      rows: unmatched.items.map((item) => ({ code: item.code, name: item.name, figures: [pieces(item.till), price(item.price)] })),
      nothing: "Everything in stock in Candela is here. New stock goes on the website by itself, with the next sync.",
      canAdd: true,
    },
    stock: {
      tab: "Stock differs",
      total: stockDiffers.count,
      explanation:
        "These are the exception: Candela has one code for all their sizes, so it can't say which one was sold or came in. Open the product and set its sizes yourself, so that they add up to Candela's number.",
      columns: ["Candela", "Website"],
      rows: stockDiffers.items.map((item) => ({ ...item, figures: [pieces(item.till ?? 0), pieces(item.website)] })),
      nothing: "Every product has Candela's stock.",
    },
    price: {
      tab: "Price differs",
      total: priceDiffers.count,
      explanation: "The sizes of these have different prices in Candela, and the website shows the highest one in stock. Without a price in Candela, the website keeps its own.",
      columns: ["Candela", "Website"],
      rows: priceDiffers.items.map((item) => ({ ...item, figures: [price(item.till), price(item.website)] })),
      nothing: "Every product has Candela's price.",
    },
  };
}

function Lists({ lists, list, page }: { lists: PosReportLists } & ReturnType<typeof parsePosParams>) {
  const all = describe(lists);
  const { explanation, columns, rows, nothing, canAdd, tab } = all[list];
  const shown = paginate(rows, page, 100);
  return (
    <section aria-label="What needs you" className="flex min-w-0 flex-col gap-5">
      <NavTabs aria-label="What needs you">
        {Object.entries(all).map(([key, { tab: label, total }]) => (
          <NavTab key={key} href={key === "new" ? PATH : `${PATH}?list=${key}`} active={key === list}>
            {label} <span className="type-narrow">{total.toLocaleString("en-PK")}</span>
          </NavTab>
        ))}
      </NavTabs>
      {rows.length ? (
        <>
          <div className="flex flex-col items-start gap-4">
            <p className="max-w-[65ch] text-sm text-muted-foreground">{explanation}</p>
            {canAdd ? <ActionButton action={addFromCandela.bind(null, null)} label="Add all as drafts" pendingLabel="Adding…" /> : null}
          </div>
          <Table aria-label={tab}>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                {columns.map((column) => <TableHead key={column} className="text-right">{column}</TableHead>)}
                {canAdd ? <TableHead><span className="sr-only">Add</span></TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.items.map((row) => (
                <TableRow key={`${row.code} ${row.productId ?? ""}`}>
                  <TableCell className="w-full whitespace-normal">
                    <span className="flex flex-col gap-0.5">
                      {row.productId ? (
                        <Link href={`/admin/products/${row.productId}`} prefetch={false} className="w-fit font-semibold underline-offset-4 hover:underline">{row.name || row.code}</Link>
                      ) : (
                        <strong className="font-semibold">{row.name || row.code}</strong>
                      )}
                      <span className="text-xs text-muted-foreground">{row.code}</span>
                    </span>
                  </TableCell>
                  {row.figures.map((figure, index) => <TableCell key={columns[index]} className="type-narrow text-right text-base font-semibold">{figure}</TableCell>)}
                  {canAdd ? (
                    <TableCell className="whitespace-normal">
                      <ActionButton action={addFromCandela.bind(null, row.code)} ariaLabel={`Add ${row.name || row.code}`} variant="secondary">Add</ActionButton>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination page={shown} path={PATH} params={list === "new" ? {} : { list }} noun={shown.total === 1 ? "code" : "codes"} />
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>{nothing}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </section>
  );
}
