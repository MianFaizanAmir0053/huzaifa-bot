import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionState } from "../components/admin/form-status";
import type { SendResult } from "../gateway/admin-client";
import { formatPhone, normalizePhone } from "../lib/phone";
import { adminChat, DEFAULT_SHOP_SETTINGS } from "./settings";
import { loadShopSettings, saveShopSettings } from "./settings-store";

// The shop's two WhatsApp numbers, as they are set under /admin/whatsapp.

// The chat that gets the bot's alerts, for code that needs nothing else from the settings. Undefined: none is set up.
export async function loadAdminChat(client: SupabaseClient): Promise<string | undefined> {
  return adminChat(await loadShopSettings(client).catch(() => DEFAULT_SHOP_SETTINGS), process.env.SUPPORT_WA_ID);
}

// Who gets the bot's alerts. A message goes there at once: with one wrong digit, a stranger would get the names and
// addresses of customers.
export async function saveAdminNumber(client: SupabaseClient, typed: string, send: (chatId: string, text: string) => Promise<SendResult>): Promise<ActionState> {
  const adminNumber = normalizePhone(typed);
  if (!adminNumber) return { error: "Not saved. Write the whole number, like 0300 1234567." };
  const current = await loadShopSettings(client, { fresh: true });
  await saveShopSettings(client, { ...current, adminNumber });

  const bot = current.shopName ? `the ${current.shopName} bot` : "your shop's bot";
  const sent = await send(`${adminNumber}@c.us`, `Alerts from ${bot} come to this number now: orders, payments and customers who need a person.`);
  if (sent.ok) return { message: `Saved. A test message is on its way to ${formatPhone(adminNumber)}. If it doesn't arrive, check the number.` };
  // WhatsApp refused it (a number without WhatsApp, say) or didn't answer.
  if (sent.reason === "unsure") return { error: `Saved, but the test message may not have gone out. If nothing arrives on ${formatPhone(adminNumber)}, check that the number is right and has WhatsApp.` };
  // Never sent, which says nothing about the number.
  return { message: "Saved, but no test message could be sent right now. Once the bot is connected, save again to try the number." };
}

// The chat that the website's WhatsApp buttons open.
export async function saveWebsiteNumber(client: SupabaseClient, whatsappNumber: string): Promise<void> {
  const current = await loadShopSettings(client, { fresh: true });
  await saveShopSettings(client, { ...current, storefront: { ...current.storefront, whatsappNumber } });
}
