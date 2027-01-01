import { describe, expect, it } from "vitest";
import { MediaUploadGrantSchema } from "@huzaifa/contracts";
import { BrainClient } from "./brain-client.js";

const PATH = "/storage/v1/object/upload/sign/inbound-media/messages/a/b.jpg?token=t";
const grantFor = (signedUrl: string) => ({ bucket: "inbound-media" as const, objectPath: "messages/a/b.jpg", signedUrl, expiresAt: "2026-12-26T12:00:00.000Z" });

function client() {
  const uploads: string[] = [];
  const fetchImplementation = (async (url: URL | string) => {
    uploads.push(String(url));
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  return { uploads, brain: new BrainClient({ baseUrl: "http://127.0.0.1:3000", hmacSecret: "x".repeat(32), timeoutMs: 1_000, fetchImplementation }) };
}

describe("a voice note", () => {
  it("goes to the brain signed, and comes back as words, or as nothing when nobody could make it out", async () => {
    const asked: { url: string; signature: string | null; body: unknown }[] = [];
    const answers = ["bhai hoodie hai?", null];
    const fetchImplementation = (async (url: URL | string, init?: RequestInit) => {
      asked.push({ url: String(url), signature: new Headers(init?.headers).get("x-huzaifa-signature"), body: JSON.parse(String(init?.body)) });
      return Response.json({ said: answers.shift() });
    }) as typeof fetch;
    const brain = new BrainClient({ baseUrl: "http://127.0.0.1:3000", hmacSecret: "x".repeat(32), timeoutMs: 1_000, fetchImplementation });
    const note = { messageId: "v1", mimeType: "audio/ogg; codecs=opus", dataBase64: "T2dnUw==" };
    expect(await brain.writeDown(note)).toEqual({ said: "bhai hoodie hai?" });
    expect(asked).toEqual([{ url: "http://127.0.0.1:3000/api/gateway/voice", signature: expect.stringMatching(/^[a-f0-9]{64}$/), body: note }]);
    expect(await brain.writeDown(note)).toEqual({ said: null });
    // Not a sound at all: it never leaves the gateway.
    await expect(brain.writeDown({ ...note, mimeType: "application/pdf" })).rejects.toThrow();
    expect(asked).toHaveLength(2);
  });
});

describe("a customer's photo", () => {
  it("is uploaded over https, or over http to this machine's own database", async () => {
    for (const origin of ["https://shop.supabase.co", "http://127.0.0.1:15421", "http://localhost:54321"]) {
      const { brain, uploads } = client();
      await brain.uploadMedia(MediaUploadGrantSchema.parse(grantFor(origin + PATH)), new Uint8Array([1]), "image/jpeg");
      expect(uploads, origin).toEqual([origin + PATH]);
    }
  });

  it("never leaves the machine unencrypted, nor goes anywhere but the inbox for photos", async () => {
    const { brain, uploads } = client();
    expect(() => MediaUploadGrantSchema.parse(grantFor("http://shop.example.com" + PATH))).toThrow("HTTPS");
    await expect(brain.uploadMedia(grantFor("http://shop.example.com" + PATH), new Uint8Array([1]), "image/jpeg")).rejects.toThrow("invalid media upload URL");
    await expect(brain.uploadMedia(grantFor("http://127.0.0.1:15421/elsewhere"), new Uint8Array([1]), "image/jpeg")).rejects.toThrow("invalid media upload URL");
    expect(uploads).toEqual([]);
  });
});
