import { MAX_VOICE_BYTES, VoiceNoteSchema, type VoiceNoteResult } from "@huzaifa/contracts";
import { nameWordsFor, writeDownVoiceNote } from "@/agent/voice";
import { willAnswerLater } from "@/agent/waiting";
import { createSupabaseBrainRepository } from "@/catalog/repository";
import { getServerEnvironment, getVisionEnvironment } from "@/config/env";
import { verifyGatewaySignature } from "@/security/gateway-signature";
import { readLimitedBody } from "@/security/request-body";

export const runtime = "nodejs";
export const maxDuration = 60;

// A limit per minute is over by then.
const VOICE_PAUSE_MS = 65_000;
// The sound as base64, and a little for the rest of the request.
const MAX_BODY_BYTES = Math.ceil(MAX_VOICE_BYTES / 3) * 4 + 1_024;

// What a customer said in a voice note. The words go back to the gateway, which sends them on like a typed message;
// nothing is stored here.
export async function POST(request: Request): Promise<Response> {
  const read = await readLimitedBody(request, MAX_BODY_BYTES);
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

  const note = VoiceNoteSchema.safeParse(payload);
  if (!note.success) return Response.json({ error: "Invalid voice note" }, { status: 400 });

  const answer = (said: string | null) => Response.json({ said } satisfies VoiceNoteResult);
  const { geminiKeys, voiceModels } = getVisionEnvironment();
  if (!geminiKeys.length) return answer(null);
  try {
    // The names only help with the spelling of brands.
    const catalog = await createSupabaseBrainRepository(environment.NEXT_PUBLIC_SUPABASE_URL, environment.SUPABASE_SERVICE_ROLE_KEY)
      .loadCatalog()
      .catch(() => []);
    const said = await writeDownVoiceNote({
      apiKey: geminiKeys,
      models: voiceModels,
      audio: { base64: note.data.dataBase64, mimeType: note.data.mimeType },
      nameWords: nameWordsFor(catalog),
    });
    return answer(said || null);
  } catch (error) {
    // Tried twice already (voice.ts). The gateway keeps the note and asks again when the AI is only busy; otherwise, and
    // in the end, the customer is asked to type it and the team to listen.
    console.error("Voice note not written down", { messageId: note.data.messageId, error: error instanceof Error ? error.message : String(error) });
    return willAnswerLater(error) ? Response.json({ said: null, waitMs: VOICE_PAUSE_MS } satisfies VoiceNoteResult) : answer(null);
  }
}
