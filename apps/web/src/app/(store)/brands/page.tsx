import { ViewTransition } from "react";
import { loadStoreItems } from "@/storefront/catalog";
import { homeOf } from "@/storefront/home";
import { pageMeta } from "@/storefront/page-meta";
import { EVERYTHING } from "@/storefront/types";
import { BrandWall } from "../_components/brand-wall";
import { StoreLink } from "../_components/store-link";

export const generateMetadata = () => pageMeta("Brands", "The brands in the shop right now, with their prices.", "/brands");

export default async function BrandsPage() {
  const { brands } = homeOf(await loadStoreItems().catch(() => []));
  return (
    <ViewTransition enter="page" exit="page" default="none">
      <main className="info wrap">
        <header className="info-head">
          <h1>Pick <em>your brand</em></h1>
          <p className="info-lead">{brands.length ? "These have the most pieces in the shop right now." : "The brands didn't load. Please try again in a moment."} <StoreLink href={EVERYTHING}>See everything</StoreLink></p>
        </header>
        <BrandWall brands={brands} className="all" />
      </main>
    </ViewTransition>
  );
}
