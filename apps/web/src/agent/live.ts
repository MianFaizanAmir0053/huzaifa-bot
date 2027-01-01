import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createProductPhotoLoader } from "@/catalog/image-embeddings";
import { createInboundImageLoader } from "@/catalog/inbound-media";
import type { SupabaseBrainRepository } from "@/catalog/repository";
import { getAppBaseUrl, getVisionEnvironment } from "@/config/env";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { SupabaseOrderStore } from "@/orders/store";
import { adminChat, botTakesOrders, DEFAULT_SHOP_SETTINGS } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { publicSiteUrl } from "./links";
import type { OrchestratorDependencies } from "./orchestrator";
import { SupabaseWaitingStore } from "./waiting-store";

// What the bot answers with on the live site: the shop's settings, its data and the AI.
export async function liveDependencies(repository: SupabaseBrainRepository, service: SupabaseClient, supportWaId: string): Promise<OrchestratorDependencies> {
  const vision = getVisionEnvironment();
  // Settings unreadable (and nothing cached): answer with the defaults.
  const shop = await loadShopSettings(service).catch(() => DEFAULT_SHOP_SETTINGS);
  return {
    repository,
    waiting: new SupabaseWaitingStore(service),
    supportChatId: adminChat(shop, supportWaId),
    shop,
    publicUrl: productImagePublicUrl,
    // The catalog website (APP_BASE_URL, or Vercel's production URL): cards and suggestions link their products.
    // A localhost or private address is ignored, so a laptop setup never sends customers dead links.
    siteUrl: publicSiteUrl(getAppBaseUrl()),
    loadImage: createInboundImageLoader(service),
    // Switched on under Admin → Shop info, together with the account numbers: the bot takes orders up to the payment.
    orders: botTakesOrders(shop) ? new SupabaseOrderStore(service) : undefined,
    // Without an AI key the bot answers with rules (greetings, search, closest items, handoff).
    agent: vision.chatKeys.length
      ? {
          apiKey: vision.chatKeys,
          baseUrl: vision.chatBaseUrl,
          // The stronger model writes replies. When it is overloaded (503s are common at peak), the other full
          // models take over before the lite one, which writes plainer replies.
          models: [...new Set([vision.proModel, ...vision.fallbackModels, vision.fastModel])],
          summaryModels: [...new Set([vision.fastModel, ...vision.fallbackModels, vision.proModel])],
          budgetMs: 30_000,
        }
      : undefined,
    // Finds products for words the keyword search doesn't know; idle until the embeddings migration is applied.
    embeddings: vision.geminiKeys.length ? { apiKey: vision.geminiKeys, model: vision.embeddingModel } : undefined,
    // Finds the products a customer's photo shows; idle until the photo search migration is applied and the
    // product photos are indexed (that happens on its own as photos are added).
    photoSearch: vision.geminiKeys.length ? { apiKey: vision.geminiKeys, model: vision.imageEmbeddingModel } : undefined,
    loadProductImage: createProductPhotoLoader(productImagePublicUrl),
    defer: (task) => after(() => task().catch((error: unknown) => console.error("Deferred memory update failed", error))),
  };
}
