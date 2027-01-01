import {
  BrainResponseSchema,
  DeliveryReportSchema,
  isLocalHttpUrl,
  MediaUploadGrantSchema,
  OwnerMessageResultSchema,
  OwnerMessageSchema,
  VoiceNoteResultSchema,
  VoiceNoteSchema,
  WaitingChatsSchema,
  type BrainResponse,
  type DeliveryAcknowledgement,
  type InboundMessage,
  type MediaUploadGrant,
  type MediaUploadRequest,
  type OwnerMessage,
  type OwnerMessageResult,
  type VoiceNote,
  type VoiceNoteResult,
  type WaitingRequest,
} from "@huzaifa/contracts";
import { BrainRequestError } from "./retry.js";
import { createGatewaySignature } from "./signature.js";

export type BrainClientOptions = {
  baseUrl: string;
  hmacSecret: string;
  timeoutMs: number;
  fetchImplementation?: typeof fetch;
};

export class BrainClient {
  private readonly fetchImplementation: typeof fetch;

  constructor(private readonly options: BrainClientOptions) {
    this.fetchImplementation = options.fetchImplementation ?? fetch;
  }

  async processMessage(message: InboundMessage) {
    const response = await this.signedRequest("/api/gateway/messages", message);
    return BrainResponseSchema.parse(await response.json());
  }

  // The chats with a message that the AI couldn't answer yet.
  async waitingChats(): Promise<string[]> {
    const response = await this.signedRequest("/api/gateway/waiting", {} satisfies WaitingRequest);
    return WaitingChatsSchema.parse(await response.json()).chats;
  }

  // The answer to what waits in one of them. No actions when it has to wait on, or needs none any more.
  async answerWaiting(chatId: string): Promise<BrainResponse> {
    const response = await this.signedRequest("/api/gateway/waiting", { chatId } satisfies WaitingRequest);
    return BrainResponseSchema.parse(await response.json());
  }

  // What was said in a voice note; null when nobody could make it out, or not yet (waitMs). The brain keeps nothing of it.
  async writeDown(note: VoiceNote): Promise<VoiceNoteResult> {
    const response = await this.signedRequest("/api/gateway/voice", VoiceNoteSchema.parse(note));
    return VoiceNoteResultSchema.parse(await response.json());
  }

  async createMediaUpload(request: MediaUploadRequest): Promise<MediaUploadGrant> {
    const response = await this.signedRequest("/api/gateway/media-upload", request);
    return MediaUploadGrantSchema.parse(await response.json());
  }

  async reportDeliveries(acknowledgements: DeliveryAcknowledgement[]): Promise<void> {
    const report = DeliveryReportSchema.parse({ acknowledgements });
    await this.signedRequest("/api/gateway/deliveries", report);
  }

  // The owner typed in a customer chat; the brain records it and pauses the bot there.
  async reportOwnerMessage(message: OwnerMessage): Promise<OwnerMessageResult> {
    const response = await this.signedRequest("/api/gateway/owner-messages", OwnerMessageSchema.parse(message));
    return OwnerMessageResultSchema.parse(await response.json());
  }

  async uploadMedia(grant: MediaUploadGrant, bytes: Uint8Array, mimeType: MediaUploadRequest["mimeType"]): Promise<void> {
    const uploadUrl = new URL(grant.signedUrl);
    if ((uploadUrl.protocol !== "https:" && !isLocalHttpUrl(grant.signedUrl)) || !uploadUrl.pathname.includes("/storage/v1/object/upload/sign/inbound-media/")) {
      throw new Error("Brain returned an invalid media upload URL");
    }

    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    const response = await this.fetchImplementation(uploadUrl, {
      method: "PUT",
      headers: {
        "cache-control": "max-age=0",
        "content-type": mimeType,
        "x-upsert": "false",
      },
      body,
      signal: AbortSignal.timeout(this.options.timeoutMs),
    });
    if (!response.ok) throw new BrainRequestError(`Media upload failed with status ${response.status}`, response.status);
  }

  private async signedRequest(path: string, payload: unknown): Promise<Response> {
    const body = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1_000));
    const response = await this.fetchImplementation(`${this.options.baseUrl}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-huzaifa-timestamp": timestamp,
        "x-huzaifa-signature": createGatewaySignature(body, timestamp, this.options.hmacSecret),
      },
      body,
      signal: AbortSignal.timeout(this.options.timeoutMs),
    });

    if (!response.ok) {
      throw new BrainRequestError(`Brain request ${path} failed with status ${response.status}`, response.status);
    }
    return response;
  }
}