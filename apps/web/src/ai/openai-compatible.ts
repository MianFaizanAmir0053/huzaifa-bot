// The same structured-output call as Gemini's generateContent, sent to an OpenAI-compatible /chat/completions
// endpoint instead (AI_BASE_URL). Errors use GeminiError, so model fallback, key rotation and cooldowns in
// gemini.ts work the same for both.
import { GeminiError, type GeminiJsonRequest, type GeminiJsonResult, type GeminiPart, type GeminiTurn } from "./gemini";

type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

type ChatResponse = {
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string } | string;
  // Some gateways answer errors as { code, message } at the top level (e.g. 403 INSUFFICIENT_BALANCE).
  code?: string;
  message?: string;
};

function toContent(parts: readonly GeminiPart[]): ContentPart[] {
  return parts.map((part) =>
    "text" in part ? { type: "text", text: part.text } : { type: "image_url", image_url: { url: `data:${part.inline_data.mime_type};base64,${part.inline_data.data}` } },
  );
}

export function toChatMessages(request: Pick<GeminiJsonRequest, "systemInstruction" | "parts" | "contents">): ChatMessage[] {
  const turns: GeminiTurn[] = request.contents ?? [{ role: "user", parts: request.parts ?? [] }];
  return [
    { role: "system", content: request.systemInstruction },
    ...turns.map((turn): ChatMessage =>
      turn.role === "model"
        ? // Earlier model answers are text only.
          { role: "assistant", content: turn.parts.map((part) => ("text" in part ? part.text : "")).join("") }
        : { role: "user", content: toContent(turn.parts) },
    ),
  ];
}

// Some models wrap JSON in a code fence or add a sentence around it.
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
    const candidate = fenced ?? trimmed.slice(trimmed.indexOf("{"), trimmed.lastIndexOf("}") + 1);
    return JSON.parse(candidate);
  }
}

const errorText = (body: ChatResponse) =>
  (typeof body.error === "string" ? body.error : body.error?.message) ??
  ([body.code, typeof body.message === "string" ? body.message : undefined].filter(Boolean).join(": ") || "request failed");

async function call(request: GeminiJsonRequest, model: string, apiKey: string, timeoutMs: number, strict: boolean): Promise<GeminiJsonResult> {
  const fetchImpl = request.fetchImpl ?? fetch;
  const messages = toChatMessages(request);
  // Without schema support the model is told the shape in words instead.
  if (!strict) messages[0] = { role: "system", content: `${request.systemInstruction}\n\nReply with one JSON object only, matching this JSON Schema:\n${JSON.stringify(request.responseJsonSchema)}` };
  let response: Response;
  try {
    response = await fetchImpl(`${request.baseUrl!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        messages,
        response_format: strict ? { type: "json_schema", json_schema: { name: "reply", strict: false, schema: request.responseJsonSchema } } : { type: "json_object" },
        max_tokens: request.maxOutputTokens ?? 1024,
        temperature: request.temperature ?? 0.2,
      }),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) throw new GeminiError(`${model} timed out`, "timeout");
    const cause = error instanceof Error ? ((error.cause as { code?: string } | undefined)?.code ?? error.message) : String(error);
    throw new GeminiError(`${model} unreachable: ${cause}`, "network");
  }
  const body = (await response.json().catch(() => ({}))) as ChatResponse;
  if (!response.ok) throw new GeminiError(`${model} HTTP ${response.status}: ${errorText(body)}`, "http", response.status);

  const choice = body.choices?.[0];
  if (choice?.message?.refusal) throw new GeminiError(`${model} refused: ${choice.message.refusal}`, "blocked");
  const text = choice?.message?.content ?? "";
  if (!text.trim()) throw new GeminiError(`${model} returned no text (finish_reason ${choice?.finish_reason ?? "unknown"})`, "empty");
  let json: unknown;
  try {
    json = extractJson(text);
  } catch {
    throw new GeminiError(`${model} returned invalid JSON`, "invalid_json");
  }
  return { json, model, inputTokens: body.usage?.prompt_tokens ?? null, outputTokens: body.usage?.completion_tokens ?? null };
}

// Models that turned down a JSON schema (HTTP 400) are asked for a plain JSON object from then on.
const noSchema = new Set<string>();

export async function generateCompatibleJson(request: GeminiJsonRequest, model: string, apiKey: string, timeoutMs: number): Promise<GeminiJsonResult> {
  if (noSchema.has(model)) return call(request, model, apiKey, timeoutMs, false);
  const started = Date.now();
  try {
    return await call(request, model, apiKey, timeoutMs, true);
  } catch (error) {
    if (!(error instanceof GeminiError && error.kind === "http" && error.status === 400)) throw error;
    noSchema.add(model);
    return call(request, model, apiKey, Math.max(1_000, timeoutMs - (Date.now() - started)), false);
  }
}
