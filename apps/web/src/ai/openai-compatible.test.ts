import { afterEach, describe, expect, it } from "vitest";
import { GeminiError, generateGeminiJson, resetModelHealth } from "./gemini";
import { extractJson, toChatMessages } from "./openai-compatible";

type Call = { url: string; body: Record<string, unknown>; auth: string | null };

function fakeFetch(answers: ((call: Call) => Response)[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const call = { url, body: JSON.parse(String(init.body)) as Record<string, unknown>, auth: new Headers(init.headers).get("authorization") };
    calls.push(call);
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]!;
    return answer(call);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const reply = (content: string, status = 200) => () => Response.json(status === 200 ? { choices: [{ message: { content } }], usage: { prompt_tokens: 12, completion_tokens: 5 } } : { error: { message: content } }, { status });

const request = {
  apiKey: "sk-test-key-0000000000000000",
  baseUrl: "https://ai.example.com/v1/",
  model: "model-a",
  systemInstruction: "You are a shop assistant.",
  responseJsonSchema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] },
};

afterEach(() => resetModelHealth());

describe("OpenAI-compatible endpoint", () => {
  it("sends the system prompt, text, photos and earlier turns as chat messages", () => {
    const messages = toChatMessages({
      systemInstruction: "Rules",
      contents: [
        { role: "user", parts: [{ text: "Is this in stock?" }, { inline_data: { mime_type: "image/png", data: "AAAA" } }] },
        { role: "model", parts: [{ text: "{\"ok\":true}" }] },
      ],
    });
    expect(messages).toEqual([
      { role: "system", content: "Rules" },
      { role: "user", content: [{ type: "text", text: "Is this in stock?" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] },
      { role: "assistant", content: "{\"ok\":true}" },
    ]);
  });

  it("asks for the schema, with the key as a bearer token, and reads the JSON answer", async () => {
    const { fetchImpl, calls } = fakeFetch([reply("{\"ok\":true}")]);
    const result = await generateGeminiJson({ ...request, parts: [{ text: "hi" }], fetchImpl });
    expect(result).toEqual({ json: { ok: true }, model: "model-a", inputTokens: 12, outputTokens: 5 });
    expect(calls[0]!.url).toBe("https://ai.example.com/v1/chat/completions");
    expect(calls[0]!.auth).toBe(`Bearer ${request.apiKey}`);
    expect(calls[0]!.body).toMatchObject({ model: "model-a", response_format: { type: "json_schema" } });
  });

  it("falls back to a plain JSON object for models that turn the schema down", async () => {
    const { fetchImpl, calls } = fakeFetch([reply("schema not supported", 400), reply("Sure:\n```json\n{\"ok\":false}\n```")]);
    const result = await generateGeminiJson({ ...request, parts: [{ text: "hi" }], fetchImpl });
    expect(result.json).toEqual({ ok: false });
    expect(calls[1]!.body.response_format).toEqual({ type: "json_object" });
    expect(String((calls[1]!.body.messages as { content: string }[])[0]!.content)).toContain("JSON Schema");
  });

  it("moves to the next model when one is out of capacity", async () => {
    const { fetchImpl, calls } = fakeFetch([reply("All available accounts exhausted", 429), reply("{\"ok\":true}")]);
    const result = await generateGeminiJson({ ...request, model: "busy", fallbackModels: ["spare"], parts: [{ text: "hi" }], fetchImpl });
    expect(result.model).toBe("spare");
    expect(calls.map((call) => call.body.model)).toEqual(["busy", "spare"]);
  });

  it("says why the gateway refused, also when it answers with a top-level code and message", async () => {
    const { fetchImpl } = fakeFetch([() => Response.json({ code: "INSUFFICIENT_BALANCE", message: "Insufficient account balance" }, { status: 403 })]);
    await expect(generateGeminiJson({ ...request, parts: [{ text: "hi" }], fetchImpl })).rejects.toThrow("model-a HTTP 403: INSUFFICIENT_BALANCE: Insufficient account balance");
  });

  it("reports empty and broken answers as such", async () => {
    await expect(generateGeminiJson({ ...request, parts: [{ text: "hi" }], fetchImpl: fakeFetch([reply("  ")]).fetchImpl })).rejects.toMatchObject({ kind: "empty" });
    await expect(generateGeminiJson({ ...request, model: "m2", parts: [{ text: "hi" }], fetchImpl: fakeFetch([reply("not json at all")]).fetchImpl })).rejects.toBeInstanceOf(GeminiError);
  });

  it("finds JSON inside fences and prose", () => {
    expect(extractJson("{\"a\":1}")).toEqual({ a: 1 });
    expect(extractJson("```json\n{\"a\":2}\n```")).toEqual({ a: 2 });
    expect(extractJson("Here you go: {\"a\":3} hope that helps")).toEqual({ a: 3 });
  });
});
