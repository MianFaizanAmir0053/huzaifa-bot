import { productImagePublicUrl } from "@/lib/supabase/service";
import { drawingOf } from "@/storefront/garments";
import { countLine, type HomeBrand } from "@/storefront/home";
import { Picture } from "./home-parts";
import { StoreLink } from "./store-link";

// A picture, the count and the lowest price for each brand. Seven have the first one large (store.css).
export function BrandWall({ brands, className = "" }: { brands: HomeBrand[]; className?: string }) {
  return (
    <ul className={`brand-wall ${className}`}>
      {brands.map(({ cover, ...brand }, index) => (
        <li key={brand.href} data-rise="">
          <StoreLink href={brand.href} className="brand-tile">
            <Picture piece={{ image: cover.imagePaths[0] ? productImagePublicUrl(cover.imagePaths[0]) : null, drawing: drawingOf(cover) }} sizes={index ? "(min-width: 900px) 20vw, 50vw" : "(min-width: 900px) 40vw, 100vw"} />
            <span className="brand-label"><span className="brand-name">{brand.name}</span><span className="brand-note">{countLine(brand)}</span></span>
          </StoreLink>
        </li>
      ))}
    </ul>
  );
}
