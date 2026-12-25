import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetModelHealth } from "../ai/gemini";
import { DEFAULT_SHOP_SETTINGS } from "../shop/settings";
import { runAgent } from "./agent";
import { createProductRefs } from "./compose";

const reply = () =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          content: { parts: [{ text: JSON.stringify({ language: "en", tool_calls: [], messages: ["Hi! How can I help?"], show_products: [], handoff: { requested: false, reason: "" }, customer: { name: "", city: "" } }) }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 },
    }),
    { status: 200 },
  );

beforeEach(() => resetModelHealth());
afterEach(() => vi.useRealTimers());

describe("the time the stronger models get", () => {
  it("is 12 seconds on Gemini too, before only the last model is asked", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const attempts: string[] = [];
    // The strongest model takes 8 s to answer that it's overloaded: the next strong model still gets its turn.
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes("/pro:")) {
        vi.setSystemTime(Date.now() + 8_000);
        return new Response(JSON.stringify({ error: { message: "The model is overloaded." } }), { status: 503 });
      }
      return reply();
    });
    const result = await runAgent({
      apiKey: ["k".repeat(30)],
      models: ["pro", "flash", "lite"],
      shop: DEFAULT_SHOP_SETTINGS,
      contextText: "CUSTOMER MESSAGE: hi",
      catalog: [],
      refs: createProductRefs(),
      products: new Map(),
      chatId: "c@c.us",
      publicUrl: (path) => path,
      onAttempt: (attempt) => void attempts.push(`${attempt.model} ${attempt.outcome}`),
      fetchImpl,
    });
    expect(attempts).toEqual(["pro 503", "flash ok"]);
    expect(result.model).toBe("flash");
  });
});
