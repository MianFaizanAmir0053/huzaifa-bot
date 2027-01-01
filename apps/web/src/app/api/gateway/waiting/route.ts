import { after } from "next/server";
import { WaitingRequestSchema, type WaitingChats } from "@huzaifa/contracts";
import { liveDependencies } from "@/agent/live";
import { answerWaiting } from "@/agent/orchestrator";
import { waitingAlert } from "@/agent/waiting";
import { SupabaseWaitingStore } from "@/agent/waiting-store";
import { createSupabaseBrainRepository } from "@/catalog/repository";
import { getAppBaseUrl, getServerEnvironment } from "@/config/env";
import { publicSiteUrl } from "@/agent/links";
import { sendGatewayMessage } from "@/gateway/admin-client";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyGatewaySignature } from "@/security/gateway-signature";
import { readLimitedBody } from "@/security/request-body";
import { loadAdminChat } from "@/shop/numbers";

export const runtime = "nodejs";
// As long as an answer to a new message may take.
export const maxDuration = 60;

// The gateway asks from time to time: whose answer waits for the AI, and then for the answer of one of them.
export async function POST(request: Request): Promise<Response> {
  const read = await readLimitedBody(request);
  if (!read.ok) return read.response;
  let environment;
  try {
    environment = getServerEnvironment();
  } catch {
    return Response.json({ error: "Server configuration is invalid" }, { status: 503 });
  }

  const authenticated = verifyGatewaySignature({
    body: read.body,
    timestamp: request.headers.get("x-huzaifa-timestamp"),
    signature: request.headers.get("x-huzaifa-signature"),
    secret: environment.GATEWAY_HMAC_SECRET,
  });
  if (!authenticated) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(read.body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = WaitingRequestSchema.safeParse(payload);
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const service = createSupabaseServiceClient();
  const { chatId } = parsed.data;
  try {
    if (chatId) {
      const repository = createSupabaseBrainRepository(environment.NEXT_PUBLIC_SUPABASE_URL, environment.SUPABASE_SERVICE_ROLE_KEY);
      return Response.json(await answerWaiting(chatId, await liveDependencies(repository, service, environment.SUPPORT_WA_ID)));
    }
    const store = new SupabaseWaitingStore(service);
    const chats = await store.chats();
    if (chats.length) {
      after(async () => {
        try {
          const supportChatId = await loadAdminChat(service);
          const customers = supportChatId ? await store.toTellTeam() : [];
          if (supportChatId && customers.length) await sendGatewayMessage(supportChatId, waitingAlert(customers, publicSiteUrl(getAppBaseUrl())));
        } catch (error) {
          console.error("The team wasn't told who waits for the AI", error);
        }
      });
    }
    return Response.json({ chats } satisfies WaitingChats);
  } catch (error) {
    console.error("Answering what waits for the AI failed", { error });
    return Response.json({ error: "Could not answer" }, { status: 500 });
  }
}
