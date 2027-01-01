import { describe, expect, it } from "vitest";
import {
  BrainResponseSchema,
  InboundMessageSchema,
  MAX_VOICE_BYTES,
  MediaUploadGrantSchema,
  MediaUploadRequestSchema,
  VoiceNoteResultSchema,
  VoiceNoteSchema,
  WaitingRequestSchema,
} from "./index.js";

describe("InboundMessageSchema", () => {
  it("accepts a valid text message", () => {
    const result = InboundMessageSchema.safeParse({
      eventId: "evt-1",
      messageId: "wamid-1",
      chatId: "923001234567@c.us",
      occurredAt: "2026-09-28T00:00:00.000Z",
      type: "text",
      text: "Do you have this in medium?",
    });

    expect(result.success).toBe(true);
  });

  it("rejects an image event without uploaded media", () => {
    const result = InboundMessageSchema.safeParse({
      eventId: "evt-2",
      messageId: "wamid-2",
      chatId: "923001234567@c.us",
      occurredAt: "2026-09-28T00:00:00.000Z",
      type: "image",
    });

    expect(result.success).toBe(false);
  });

  it("needs words, or the name of what couldn't be opened", () => {
    const event = { eventId: "evt-3", messageId: "wamid-3", chatId: "923001234567@c.us", occurredAt: "2026-09-28T00:00:00.000Z", type: "text" };
    expect(InboundMessageSchema.safeParse({ ...event, text: " " }).success).toBe(false);
    expect(InboundMessageSchema.safeParse({ ...event, unopened: "sticker" }).success).toBe(false);
    for (const unopened of ["voice", "document"]) expect(InboundMessageSchema.parse({ ...event, unopened }).unopened).toBe(unopened);
    expect(InboundMessageSchema.parse({ ...event, text: "hoodie hai?", spoken: true }).spoken).toBe(true);
    // As gateways from before voice notes send it.
    expect(InboundMessageSchema.safeParse({ ...event, text: "hoodie hai?" }).success).toBe(true);
  });
});

describe("VoiceNoteSchema", () => {
  const note = { messageId: "wamid-4", mimeType: "audio/ogg; codecs=opus", dataBase64: "T2dnUw==" };

  it("takes sounds only, up to a size a serverless function accepts", () => {
    expect(VoiceNoteSchema.safeParse(note).success).toBe(true);
    expect(VoiceNoteSchema.safeParse({ ...note, mimeType: "video/mp4" }).success).toBe(false);
    expect(VoiceNoteSchema.safeParse({ ...note, dataBase64: "" }).success).toBe(false);
    const largest = Buffer.alloc(MAX_VOICE_BYTES).toString("base64");
    expect(VoiceNoteSchema.safeParse({ ...note, dataBase64: largest }).success).toBe(true);
    expect(VoiceNoteSchema.safeParse({ ...note, dataBase64: `${largest}AAAA` }).success).toBe(false);
    expect(largest.length + 1_024).toBeLessThan(4_500_000);
  });

  it("comes back as words, or as null when nobody could make them out", () => {
    expect(VoiceNoteResultSchema.parse({ said: "hoodie hai?" }).said).toBe("hoodie hai?");
    expect(VoiceNoteResultSchema.parse({ said: null }).said).toBeNull();
    expect(VoiceNoteResultSchema.safeParse({ said: "" }).success).toBe(false);
  });
});

describe("BrainResponseSchema", () => {
  it("limits outbound actions to protect the gateway", () => {
    const actions = Array.from({ length: 9 }, (_, index) => ({
      actionId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      recipientChatId: "923001234567@c.us",
      type: "text",
      text: "Hello",
    }));

    expect(BrainResponseSchema.safeParse({ eventId: "evt-1", actions }).success).toBe(false);
  });
});

describe("media upload contracts", () => {
  it("accepts supported image metadata", () => {
    expect(
      MediaUploadRequestSchema.safeParse({
        messageId: "wamid-image-1",
        chatId: "923001234567@c.us",
        mimeType: "image/webp",
        sizeBytes: 4_096,
        fileName: "product.webp",
      }).success,
    ).toBe(true);
  });

  it("rejects oversized media and insecure grants", () => {
    expect(
      MediaUploadRequestSchema.safeParse({
        messageId: "wamid-image-2",
        chatId: "923001234567@c.us",
        mimeType: "image/jpeg",
        sizeBytes: 10 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false);
    expect(
      MediaUploadGrantSchema.safeParse({
        bucket: "inbound-media",
        objectPath: "2026-09-28/image.jpg",
        signedUrl: "http://example.com/upload",
        expiresAt: "2026-09-28T14:00:00.000Z",
      }).success,
    ).toBe(false);
  });
});
describe("DeliveryReportSchema", () => {
  it("accepts sent and failed acknowledgements and rejects empty reports", async () => {
    const { DeliveryReportSchema } = await import("./index.js");
    expect(
      DeliveryReportSchema.parse({
        acknowledgements: [
          { actionId: "7c3a4f0e-8f7b-4a3e-9f58-7bb1d0a4a111", status: "sent", providerMessageId: "true_923@c.us_ABC" },
          { actionId: "7c3a4f0e-8f7b-4a3e-9f58-7bb1d0a4a112", status: "failed", errorCode: "send_failed" },
        ],
      }).acknowledgements,
    ).toHaveLength(2);
    expect(DeliveryReportSchema.safeParse({ acknowledgements: [] }).success).toBe(false);
  });
});

describe("agent-era contracts", () => {
  it("accepts image actions with an https url and rejects http", async () => {
    const { OutboundActionSchema } = await import("./index.js");
    const base = { actionId: "7c3a4f0e-8f7b-4a3e-9f58-7bb1d0a4a111", recipientChatId: "923001234567@c.us", type: "image", objectPath: "products/x/y.jpg" };
    expect(OutboundActionSchema.safeParse({ ...base, url: "https://p.supabase.co/storage/v1/object/public/product-images/products/x/y.jpg" }).success).toBe(true);
    expect(OutboundActionSchema.safeParse({ ...base, url: "http://p.supabase.co/x.jpg" }).success).toBe(false);
  });

  it("accepts plain http only for photos on this machine (the local database in development)", async () => {
    const { OutboundActionSchema, isLocalHttpUrl } = await import("./index.js");
    const base = { actionId: "7c3a4f0e-8f7b-4a3e-9f58-7bb1d0a4a111", recipientChatId: "923001234567@c.us", type: "image", objectPath: "products/x/y.jpg" };
    for (const url of ["http://127.0.0.1:15421/storage/v1/object/public/product-images/x.jpg", "http://localhost:54321/storage/v1/object/public/product-images/x.jpg", "http://[::1]:15421/x.jpg"]) {
      expect(OutboundActionSchema.safeParse({ ...base, url }).success, url).toBe(true);
    }
    for (const url of ["http://192.168.100.9:15421/x.jpg", "http://127.0.0.1.example.com/x.jpg", "http://localhost.example.com/x.jpg", "http://10.0.0.5/x.jpg"]) {
      expect(OutboundActionSchema.safeParse({ ...base, url }).success, url).toBe(false);
      expect(isLocalHttpUrl(url), url).toBe(false);
    }
    expect(isLocalHttpUrl("https://127.0.0.1/x.jpg")).toBe(false);
    expect(isLocalHttpUrl("not a url")).toBe(false);
  });

  it("parses owner messages with default alternate ids", async () => {
    const { OwnerMessageSchema } = await import("./index.js");
    const parsed = OwnerMessageSchema.parse({ messageId: "true_x@lid_1", chatId: "98100@lid", occurredAt: "2026-09-29T10:00:00.000Z", type: "text", text: "Ji main call karta hoon" });
    expect(parsed.alternateChatIds).toEqual([]);
  });
});

describe("an answer that has to wait for the AI", () => {
  it("says when to ask again, and a side that is older leaves it out", () => {
    const response = { eventId: "e1", duplicate: false, actions: [] };
    expect(BrainResponseSchema.parse({ ...response, waitMs: 30_000 }).waitMs).toBe(30_000);
    expect(BrainResponseSchema.parse(response).waitMs).toBeUndefined();
    expect(BrainResponseSchema.safeParse({ ...response, waitMs: -1 }).success).toBe(false);
    expect(VoiceNoteResultSchema.parse({ said: null })).toEqual({ said: null });
    expect(WaitingRequestSchema.parse({})).toEqual({});
  });
});
