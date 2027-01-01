import "server-only";
import { cache } from "react";
import { getPosSecret } from "@/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { shopStatus } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { readPosProblem } from "./problem";
import { candelaStatus, type CandelaStatus } from "./status";
import { readPosHeardAt } from "./store";

function hasKey(): boolean {
  try {
    return Boolean(getPosSecret());
  } catch {
    return false;
  }
}

// For a signed-in admin. Once per request while rendering: the menu and the page both show it.
export const loadCandelaStatus = cache(async (): Promise<CandelaStatus> => {
  const service = createSupabaseServiceClient();
  const [heardAt, problem, shop] = await Promise.all([
    readPosHeardAt(await createSupabaseServerClient()),
    readPosProblem(service),
    // Without the shop's hours, any silence counts.
    loadShopSettings(service).catch(() => null),
  ]);
  return candelaStatus({ heardAt, problem, hasKey: hasKey(), isOpen: (at) => !shop || shopStatus(shop, at).open });
});
