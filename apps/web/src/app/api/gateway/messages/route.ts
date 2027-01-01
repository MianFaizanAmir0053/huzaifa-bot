import { after } from "next/server";
import { InboundMessageSchema } from "@huzaifa/contracts";
import { liveDependencies } from "@/agent/live";
import { processInboundMessage } from "@/agent/orchestrator";
import { createSupabaseBrainRepository } from "@/catalog/repository";
import { getServerEnvironment } from "@/config/env";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyGatewaySignature } from "@/security/gateway-signature";
import { readLimitedBody } from "@/security/request-body";
import { sendGatewayMessage } from "@/gateway/admin-client";

export const runtime = "nodejs";
// The agent may make a few model calls; the gateway waits up to 45s.
export const maxDuration = 60;

// Replies still "sending" after this long were never picked up by the gateway.
const STALE_DELIVERY_MS = 15 * 60_000;
let lastStaleSweep = 0;

export async function POST(request: Request): Promise<Response> {
  const read = await readLimitedBody(request);
  if (!read.ok) return read.response;
  const body = read.body;
  let environment;
  try {
    environment = getServerEnvironment();
  } catch {
    return Response.json({ error: "Server configuration is invalid" }, { status: 503 });
  }

  const authenticated = verifyGatewaySignature({
    body,
    timestamp: request.headers.get("x-huzaifa-timestamp"),
    signature: request.headers.get("x-huzaifa-signature"),
    secret: environment.GATEWAY_HMAC_SECRET,
  });
  if (!authenticated) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsedMessage = InboundMessageSchema.safeParse(payload);
  if (!parsedMessage.success) {
    return Response.json(
      { error: "Invalid message", details: parsedMessage.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const repository = createSupabaseBrainRepository(
      environment.NEXT_PUBLIC_SUPABASE_URL,
      environment.SUPABASE_SERVICE_ROLE_KEY,
    );
    const dependencies = await liveDependencies(repository, createSupabaseServiceClient(), environment.SUPPORT_WA_ID);
    const { supportChatId } = dependencies;
    const result = await processInboundMessage(parsedMessage.data, dependencies);
    // Housekeeping after the reply, at most every 10 minutes per server instance (the daily cron is the backstop):
    // replies nobody picked up are marked failed, and owner alerts among them are sent again directly.
    if (Date.now() - lastStaleSweep > 10 * 60_000) {
      lastStaleSweep = Date.now();
      after(async () => {
        try {
          const { ownerAlerts } = await repository.markStaleDeliveriesFailed(STALE_DELIVERY_MS);
          for (const alert of ownerAlerts.slice(0, 5)) await sendGatewayMessage(supportChatId, `(sent again) ${alert}`);
        } catch (error) {
          console.error("Stale delivery sweep failed", error);
        }
      });
    }
    return Response.json(result);
  } catch (error) {
    console.error("Gateway message processing failed", { eventId: parsedMessage.data.eventId, error });
    return Response.json({ error: "Message processing failed" }, { status: 500 });
  }
}
