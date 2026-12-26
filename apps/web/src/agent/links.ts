import { canonicalToken, tokenize } from "../catalog/vocabulary";
import { parseShopQuery, shopHref } from "../storefront/filter";
import { productHref, shopCategoryHref } from "../storefront/types";

// Links back to the catalog website. Only code builds them (the model never types one), from the site's public address
// without a trailing slash (APP_BASE_URL or Vercel's production URL). Without that address nothing links anywhere.

// Private hosts: `next dev` (http://localhost:3000), a computer on the shop's network, a machine name.
const PRIVATE_HOST =
  /^(?:localhost|.+\.localhost|.+\.local|.+\.internal|.+\.lan|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|::1?|f[cd][0-9a-f]*:.*|fe80:.*|[^.:]+)$/i;

// The site's address as customers can open it from WhatsApp, without a trailing slash; undefined for a missing,
// malformed, local or private one. The bot is often run from a laptop with APP_BASE_URL left on localhost, and a
// customer must never get a link that leads nowhere.
export function publicSiteUrl(url: string | undefined): string | undefined {
  const value = url?.trim();
  if (!value) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
  if (PRIVATE_HOST.test(parsed.hostname.replace(/^\[|\]$/g, ""))) return undefined;
  // Only the address and its path: a query, a fragment or a login would break every link built on it.
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

// `size` as storefront/sizes.ts writes it (SizeChoice.value): the page then opens with it picked, one tap from the order.
export function productUrl(siteUrl: string, sku: string, size = ""): string {
  return `${siteUrl}${productHref(sku)}${size ? `?size=${encodeURIComponent(size)}` : ""}`;
}

export function catalogUrl(siteUrl: string): string {
  return `${siteUrl}/`;
}

export function categoryUrl(siteUrl: string, category: string): string {
  return `${siteUrl}${shopCategoryHref(category)}`;
}

// The kids' pieces, of one category or all.
export function kidsUrl(siteUrl: string, category = ""): string {
  return `${siteUrl}${shopHref(parseShopQuery({ category, age: "kids" }))}`;
}

// "Kurtas" and "kurta", "lawn suits" and "lawn suit" are one category; plural endings only.
const plainKey = (value: string) =>
  tokenize(value)
    .map((token) => token.replace(/(.)\1+$/, "$1").replace(/(?<=\w{3})(es|s)$/, ""))
    .join(" ");
// ...and with the shop vocabulary, "kameez" is "shirt" and "jora" is "suit".
const conceptKey = (value: string) => tokenize(value).map(canonicalToken).join(" ");

// The live category someone means by `requested` ("Kurtas", "lawn suits", "Jora"), or undefined when the shop has no
// such category or several fit equally well (the caller then links the whole catalog).
export function liveCategory(requested: string, categories: Iterable<string>): string | undefined {
  const wanted = requested.trim().toLowerCase();
  if (!wanted) return undefined;
  const live = [...new Set([...categories].map((category) => category.trim()).filter(Boolean))];
  const only = (found: string[]) => (found.length === 1 ? found[0] : undefined);
  const exact = live.find((category) => category.toLowerCase() === wanted);
  if (exact) return exact;
  const plain = plainKey(wanted);
  const samePlain = plain ? live.filter((category) => plainKey(category) === plain) : [];
  if (samePlain.length) return only(samePlain);
  const concept = conceptKey(wanted);
  if (!concept) return undefined;
  const sameConcept = live.filter((category) => conceptKey(category) === concept);
  if (sameConcept.length) return only(sameConcept);
  // "suits" when the shop's only suits are its "lawn suit" category.
  const words = concept.split(" ");
  return only(live.filter((category) => words.every((word) => conceptKey(category).split(" ").includes(word))));
}
