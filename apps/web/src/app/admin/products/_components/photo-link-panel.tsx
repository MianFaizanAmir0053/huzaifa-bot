import { headers } from "next/headers";
import { networkInterfaces } from "node:os";
import { Disclosure } from "@/components/admin/disclosure";
import { getAppBaseUrl } from "@/config/env";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { readPhotoKey } from "@/photos/link";
import { countRealPhotos } from "@/photos/store";
import { loadStoreItems } from "@/storefront/catalog";
import { makePhotoLink, turnOffPhotoLink } from "../photo-link-actions";
import { ActionButton } from "./action-button";
import { CopyField } from "./copy-field";

// Where a worker's phone can open this site. While testing on the shop's own computer "localhost" only works on that
// computer, so its Wi-Fi address is offered instead.
async function siteAddress(): Promise<string> {
  const known = getAppBaseUrl();
  if (known) return known;
  const list = await headers();
  const host = list.get("host") ?? "localhost:3000";
  const [name, port] = host.split(":");
  if (process.env.NODE_ENV === "development" && (name === "localhost" || name === "127.0.0.1")) {
    const wifi = Object.values(networkInterfaces()).flat().find((address) => address?.family === "IPv4" && !address.internal && address.address.startsWith("192.168."));
    if (wifi) return `http://${wifi.address}${port ? `:${port}` : ""}`;
  }
  return `${list.get("x-forwarded-proto")?.split(",")[0] ?? "http"}://${host}`;
}

// The workers' photo page: its private link, and how far they are. Service role after the page's requireAdmin.
export async function PhotoLinkPanel() {
  const service = createSupabaseServiceClient();
  const loaded = await Promise.all([readPhotoKey(service, { fresh: true }), countRealPhotos(service), loadStoreItems(), siteAddress()]).catch((error: unknown) => {
    console.error("Photo link panel failed", error instanceof Error ? error.message : error);
    return null;
  });
  if (!loaded) return null;
  const [key, photos, items, site] = loaded;
  const done = items.filter((item) => photos.get(item.id)).length;

  return (
    <Disclosure
      summary={
        <>
          Workers&apos; photo page <span className="font-normal text-muted-foreground">{done} of {items.length} live products have a photo</span>
        </>
      }
    >
      <p className="max-w-[65ch]">
        Send this link to your workers. They add a picture and choose the product, with no sign-in. Under Sizes they note the size of products
        that have one piece left. Anyone who has the link can do both, but can&apos;t see or change anything else.
      </p>
      {key ? <CopyField label="Photo page link" value={`${site}/photos/${key}`} /> : null}
      <div className="flex flex-wrap gap-2">
        <ActionButton
          action={makePhotoLink}
          label={key ? "Make a new link" : "Make the link"}
          pendingLabel="Making…"
          variant={key ? "secondary" : "primary"}
          confirmText={key ? "The old link stops working. You'll need to send the new one to your workers." : undefined}
        />
        {key ? <ActionButton action={turnOffPhotoLink} label="Turn off" pendingLabel="Turning off…" variant="secondary" confirmText="The link stops working until you make a new one. Photos and sizes already added stay." /> : null}
      </div>
    </Disclosure>
  );
}
