"use server";

import { requireAdmin } from "@/auth/admin";
import { loadCandelaStatus } from "@/pos/load-status";
import type { CandelaStatus } from "@/pos/status";

// For the menu, which stays on screen while pages come and go. Null: couldn't look.
export async function refreshCandelaStatus(): Promise<CandelaStatus | null> {
  await requireAdmin();
  return loadCandelaStatus().catch(() => null);
}
