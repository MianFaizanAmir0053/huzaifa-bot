import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetModelHealth } from "../ai/gemini";
import { getVisionEnvironment } from "../config/env";
import { nameWordsFor, writeDownVoiceNote } from "./voice";

beforeEach(() => resetModelHealth());
afterEach(() => vi.unstubAllEnvs());

const heard = (note: { speech: boolean; said: string }) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(note) }] }, finishReason: "STOP" }] });
const busy = () => Response.json({ error: { message: "high demand" } }, { status: 503 });

function listen(answers: Response[], options: { models?: string[]; budgetMs?: number } = {}) {
  const asked: { url: string; body: string }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(url), body: String(init?.body) });
    return answers.shift() ?? busy();
  }) as typeof fetch;
  const said = writeDownVoiceNote({ apiKey: "k".repeat(30), models: options.models ?? ["light"], audio: { base64: "T2dnUw==", mimeType: "audio/ogg; codecs=opus" }, nameWords: ["hoodie", "zara"], budgetMs: options.budgetMs, pauseMs: 0, fetchImpl });
  return { asked, said };
}

describe("a voice note", () => {
  it("is written down word for word, with the shop's names for the spelling", async () => {
    const { asked, said } = listen([heard({ speech: true, said: "  bhai Zara ki   hoodie hai? " })]);
    expect(await said).toBe("bhai Zara ki hoodie hai?");
    const { parts } = JSON.parse(asked[0]!.body).contents[0];
    expect(parts[0].text).toBe("Words in the shop's names: hoodie, zara");
    expect(parts[1].inline_data).toEqual({ mime_type: "audio/ogg", data: "T2dnUw==" });
  });

  it("without understandable speech gives no words, whatever the model wrote", async () => {
    expect(await listen([heard({ speech: false, said: "shukriya" })]).said).toBe("");
  });

  it("gets a second try when the model is busy for a moment, and is given up after that", async () => {
    const second = listen([busy(), heard({ speech: true, said: "hoodie hai?" })]);
    expect(await second.said).toBe("hoodie hai?");
    expect(second.asked).toHaveLength(2);
    const never = listen([]);
    await expect(never.said).rejects.toThrow();
    expect(never.asked).toHaveLength(2);
    // Too late for another: the customer is waiting.
    const late = listen([], { budgetMs: 4_000 });
    await expect(late.said).rejects.toThrow();
    expect(late.asked).toHaveLength(1);
  });

  it("is heard by Google's own models, the quickest first, also when another provider writes the replies", () => {
    for (const [name, value] of Object.entries({ GEMINI_MODEL: "", GEMINI_MODEL_FAST: "light", GEMINI_MODEL_PRO: "strong", GEMINI_MODEL_FALLBACKS: "middle,light", AI_BASE_URL: "https://ai.example.com", AI_API_KEY: "k".repeat(30), AI_MODEL_FAST: "other" })) vi.stubEnv(name, value);
    expect(getVisionEnvironment()).toMatchObject({ fastModel: "other", voiceModels: ["light", "middle", "strong"] });
    vi.stubEnv("AI_BASE_URL", "");
    expect(getVisionEnvironment()).toMatchObject({ fastModel: "light", proModel: "strong", voiceModels: ["light", "middle", "strong"] });
  });
});

describe("the words of the shop's names", () => {
  it("come once each, the most used first", () => {
    expect(nameWordsFor([{ name: "Zara Hoodie (FS)" }, { name: "Levi's 511 Jeans" }, { name: "BDG hoodie" }])).toEqual(["hoodie", "zara", "levi's", "jeans", "bdg"]);
  });
});
