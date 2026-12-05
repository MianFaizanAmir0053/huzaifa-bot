"use client";

import { ArrowDown, ArrowUp, Plus, Search, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { PickerProduct } from "@/landing/pages";
import { formatRs } from "@/storefront/types";

// Shown at once in the search results; typing narrows it down.
const SHOWN = 40;

function Thumb({ product }: { product: PickerProduct }) {
  return product.image ? (
    // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail
    <img src={product.image} alt="" width={36} height={48} loading="lazy" className="h-12 w-9 shrink-0 rounded-sm bg-muted object-cover" />
  ) : (
    <span className="h-12 w-9 shrink-0 rounded-sm bg-muted" aria-hidden="true" />
  );
}

function Details({ product }: { product: PickerProduct }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium">{product.name}</p>
      <p className="truncate text-xs text-muted-foreground">{[product.sku, product.color, formatRs(product.pricePkr)].filter(Boolean).join(" · ")}</p>
    </div>
  );
}

function StatusBadge({ product }: { product: PickerProduct }) {
  if (product.status === "draft") return <Badge variant="secondary">Draft: not shown yet</Badge>;
  if (!product.inStock) return <Badge variant="outline">Sold out</Badge>;
  return null;
}

// Every search word must appear in the name, code, colour or category.
function matcher(query: string): (product: PickerProduct) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return () => true;
  return (product) => {
    const text = `${product.name} ${product.sku} ${product.color ?? ""} ${product.category}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
}

// The page's products, in the order the store shows them (sold-out ones go last there automatically). The list
// travels with the form as JSON in a hidden field, so one Save stores everything together.
// `hiding`: the page is a drop that isn't open yet, so its products are hidden everywhere until it opens.
export function ProductPicker({ products, initialIds, hiding = false }: { products: PickerProduct[]; initialIds: string[]; hiding?: boolean }) {
  const id = useId();
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [selected, setSelected] = useState(() => [...new Set(initialIds)].filter((productId) => byId.has(productId)));
  const [query, setQuery] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const gone = initialIds.filter((productId) => !byId.has(productId)).length;
  const drafts = selected.filter((productId) => byId.get(productId)?.status === "draft").length;

  const matches = useMemo(() => {
    const chosen = new Set(selected);
    const matches = matcher(query);
    return products.filter((product) => !chosen.has(product.id) && matches(product));
  }, [products, query, selected]);

  function add(productIds: string[]) {
    setSelected((current) => [...current, ...productIds.filter((productId) => !current.includes(productId))]);
    setAnnouncement(productIds.length === 1 ? `Added ${byId.get(productIds[0]!)?.name ?? "product"}.` : `Added ${productIds.length} products.`);
  }

  function remove(productId: string) {
    setSelected((current) => current.filter((other) => other !== productId));
    setAnnouncement(`Removed ${byId.get(productId)?.name ?? "product"}.`);
  }

  function move(index: number, step: -1 | 1) {
    setSelected((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + step, 0, item!);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <input type="hidden" name="productIds" value={JSON.stringify(selected)} />
      <p className="sr-only" aria-live="polite">{announcement}</p>

      <section className="flex flex-col gap-2" aria-labelledby={`${id}-chosen`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${id}-chosen`} className="text-sm font-medium">On this page ({selected.length})</h3>
          {selected.length > 1 ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSelected([]); setAnnouncement("Removed every product."); }}>
              Remove all
            </Button>
          ) : null}
        </div>
        {gone ? <p className="text-xs text-muted-foreground">{gone === 1 ? "1 product was" : `${gone} products were`} archived or deleted since; saving takes {gone === 1 ? "it" : "them"} off the list.</p> : null}
        {hiding && selected.length ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Until the drop opens, these pieces are hidden everywhere: the shop, search, other collections and the WhatsApp bot.
            {drafts ? ` ${drafts === 1 ? "1 is" : `${drafts} are`} still a draft and won't show when it opens: publish ${drafts === 1 ? "it" : "them"} now, the drop keeps ${drafts === 1 ? "it" : "them"} hidden until then.` : null}
          </p>
        ) : null}
        {selected.length ? (
          <ol className="divide-y rounded-lg border">
            {selected.map((productId, index) => {
              const product = byId.get(productId)!;
              return (
                <li key={productId} className="flex items-center gap-3 p-2">
                  <span className="w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                  <Thumb product={product} />
                  <Details product={product} />
                  <StatusBadge product={product} />
                  <div className="flex shrink-0 items-center">
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${product.name} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${product.name} down`} disabled={index === selected.length - 1} onClick={() => move(index, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${product.name}`} onClick={() => remove(productId)}>
                      <X />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No products yet. Find them below and add them.</p>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby={`${id}-add`}>
        <h3 id={`${id}-add`} className="text-sm font-medium">Add products</h3>
        <InputGroup>
          <InputGroupAddon>
            <Search aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search products to add"
            placeholder="Name, code, colour or category"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // Enter must not save the whole form.
            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
          />
        </InputGroup>
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{matches.length === 0 ? (products.length ? "Nothing else matches." : "No products yet. Add some under Products first.") : `${matches.length} not on the page yet`}</span>
          {matches.length > 1 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => add(matches.map((product) => product.id))}>
              <Plus data-icon="inline-start" aria-hidden="true" /> Add all {matches.length}
            </Button>
          ) : null}
        </div>
        {matches.length ? (
          <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
            {matches.slice(0, SHOWN).map((product) => (
              <li key={product.id} className="flex items-center gap-3 p-2">
                <Thumb product={product} />
                <Details product={product} />
                <StatusBadge product={product} />
                <Button type="button" variant="secondary" size="sm" aria-label={`Add ${product.name}`} onClick={() => add([product.id])}>
                  <Plus data-icon="inline-start" aria-hidden="true" /> Add
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {matches.length > SHOWN ? <p className="text-xs text-muted-foreground">Showing {SHOWN} of {matches.length}. Type more to narrow it down.</p> : null}
      </section>
    </div>
  );
}
