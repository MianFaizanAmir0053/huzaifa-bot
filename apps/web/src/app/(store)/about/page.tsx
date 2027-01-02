import { productImagePublicUrl } from "@/lib/supabase/service";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { drawingOf } from "@/storefront/garments";
import { homeOf } from "@/storefront/home";
import { pageMeta } from "@/storefront/page-meta";
import { categoryName, formatRs, productHref } from "@/storefront/types";
import { Picture } from "../_components/home-parts";
import { InfoPage, InfoPart } from "../_components/info-page";
import { StoreLink } from "../_components/store-link";

export const generateMetadata = () => pageMeta("About us", "Who we are and how the shop works.", "/about");

const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));
const lower = (name: string) => name.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());

export default async function AboutPage() {
  const [shop, items] = await Promise.all([getShop(), loadStoreItems().catch(() => [])]);
  const { hero, types, brands } = homeOf(items);
  const facts = [
    { value: items.length, label: "pieces to pick from" },
    { value: brands.length, label: "brands with a few pieces each" },
    { value: types.length, label: "kinds of clothing" },
  ].filter((fact) => fact.value > 1);
  const kinds = listed(types.slice(0, 4).map((type) => lower(categoryName(type.value))));
  const known = listed(brands.slice(0, 3).map((brand) => brand.name));
  const lead = shop.about || (kinds ? `We sell ${kinds}${known ? `, from names like ${known}` : ""}.` : undefined);
  return (
    <InfoPage href="/about" title={<>One shop, <em>many labels</em></>} lead={lead}>
      {facts.length ? <dl className="about-facts" data-rise="">{facts.map((fact) => <div key={fact.label}><dd>{fact.value.toLocaleString("en")}</dd><dt>{fact.label}</dt></div>)}</dl> : null}
      {hero.length ? (
        <ul className="about-pieces" data-rise="">
          {hero.map((item) => (
            <li key={item.id}><StoreLink href={productHref(item.sku)}><Picture piece={{ image: item.imagePaths[0] ? productImagePublicUrl(item.imagePaths[0]) : null, drawing: drawingOf(item) }} sizes="(min-width: 900px) 20vw, 33vw" /><span>{formatRs(item.pricePkr)}</span><span className="sr-only">{item.name}</span></StoreLink></li>
          ))}
        </ul>
      ) : null}
      <InfoPart title="How we work">
        <ul className="info-list">
          <li>Prices and stock on this website come from the till in our shop.</li>
          <li>You order by chatting. No account, no form to fill in here.</li>
          <li>Not sure of your size? Tell us your chest measurement and we help you choose.</li>
        </ul>
      </InfoPart>
      {shop.address ? <InfoPart title="Come by"><p className="pre">{shop.address}</p><p><StoreLink href="/contact">Hours and contact</StoreLink></p></InfoPart> : null}
    </InfoPage>
  );
}
