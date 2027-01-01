import {
  InboundMessageSchema,
  isLocalHttpUrl,
  MediaUploadRequestSchema,
  type DeliveryAcknowledgement,
  type InboundMessage,
  type OutboundAction,
} from "@huzaifa/contracts";
import type { BrainClient } from "./brain-client.js";
import { defaultSleep, withRetry, type Sleep } from "./retry.js";
import { NotSentError, type GatewayMedia, type TransportMessage, type TransportOwnerMessage, type WhatsAppTransport } from "./transport.js";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_LENGTH = 4_000;
// WhatsApp drops "typing…" after about 25 seconds; the brain can take longer than that.
const TYPING_REFRESH_MS = 20_000;
// The brain may only make the gateway download public catalog photos.
const PRODUCT_IMAGE_PATH = "/storage/v1/object/public/product-images/";
// Messages that arrive while a chat's previous turn is still being answered join one follow-up turn, up to this many.
const MAX_BATCH_MESSAGES = 10;
// After the owner types in a chat, the gateway stays out of it: no "typing…", no fallback messages.
const OWNER_QUIET_MS = 3 * 60 * 60 * 1_000;

// A voice note that the AI can't write down now (its limit is reached, or it is overloaded) is kept here and tried again,
// with growing pauses. After an hour the customer is asked to type it, and the team to listen.
const KEEP_VOICE_MS = 60 * 60_000;
const LONGEST_VOICE_PAUSE_MS = 10 * 60_000;
// They are in memory only, up to 3 MB each.
const MAX_KEPT_VOICE_NOTES = 20;

// Chats that are never customers: groups, status updates, broadcast lists, channels.
const NON_CUSTOMER_CHAT = /@(g\.us|broadcast|newsletter)$/;

// Language is unknown when the brain is unreachable, so the fallback carries English and Roman Urdu.
export const FALLBACK_REPLY =
  "Sorry, we're having a temporary problem. Please try again in a few minutes.\nMaazrat, abhi thori technical kharabi hai. Kuch dair baad dobara message karein.";

export type ProcessorLogger = {
  warn(details: Record<string, unknown>, message: string): void;
  error(details: Record<string, unknown>, message: string): void;
};

export type ProcessorOptions = {
  brainRetryDelaysMs?: readonly number[];
  sendRetryDelaysMs?: readonly number[];
  // Pauses between tries while WhatsApp reconnects; the reply is given up after the last one.
  reconnectDelaysMs?: readonly number[];
  // Quiet time after a customer's latest message before the burst is answered as one turn.
  mergeWindowMs?: number;
  // Longest the first message of a burst waits for the rest, however long the customer keeps typing.
  maxMergeWaitMs?: number;
  // Typing pause between consecutive messages to the same chat.
  sendPauseMs?: number;
  // When set (e.g. "https://xyz.supabase.co"), product photos must come from exactly this origin.
  mediaOrigin?: string;
  sleep?: Sleep;
  logger?: ProcessorLogger;
  // An answer has to wait for the AI: ask for it again after that long (waiting.ts).
  onWaiting?: (waitMs: number) => void;
};

// One message of a burst. A voice note is being written down from the moment it comes in: `said` is null when nobody
// could make it out, or not yet (waitMs).
type Said = { said: string | null; waitMs?: number };
type Part = { message: TransportMessage; said?: Promise<Said> };
type KeptVoice = { message: TransportMessage; until: number; pauseMs: number; timer?: NodeJS.Timeout };

// What a burst comes to: its words, and what came with it that couldn't be opened or made out.
type Words = { text?: string; spoken?: boolean; unopened?: TransportMessage["unopened"]; quoted: string[] };

type Batch = {
  parts: Part[];
  openedAt: number;
  timer?: NodeJS.Timeout;
  // Set while the batch waits for the chat's previous turn to finish.
  waiting?: boolean;
  done: Promise<void>;
  settle: () => void;
};

type Typing = {
  show(chatId: string): Promise<void>;
  stop(): Promise<void>;
};

// About four minutes. A login that gets stuck is only restarted after two (whatsapp-web.ts READY_WATCHDOG_MS), and
// a customer still wants the answer then.
const RECONNECT_DELAYS_MS = [2_000, 3_000, 5_000, 10_000, 10_000, 15_000, 15_000, 30_000, 30_000, 30_000, 30_000, 30_000, 30_000];

const silentLogger: ProcessorLogger = { warn() {}, error() {} };
const noTyping: Typing = { show: async () => undefined, stop: async () => undefined };

export class MessageProcessor {
  private readonly chatQueues = new Map<string, Promise<void>>();
  // Per chat, the burst still inside its merge window.
  private readonly pendingBatches = new Map<string, Batch>();
  private readonly brainRetryDelaysMs: readonly number[];
  private readonly sendRetryDelaysMs: readonly number[];
  private readonly reconnectDelaysMs: readonly number[];
  private readonly mergeWindowMs: number;
  private readonly maxMergeWaitMs: number;
  private readonly sendPauseMs: number;
  private readonly mediaOrigin: string | undefined;
  private readonly sleep: Sleep;
  private readonly logger: ProcessorLogger;
  private readonly onWaiting: (waitMs: number) => void;
  private readonly keptVoice = new Set<KeptVoice>();
  private draining = false;
  // Chat id -> until when the owner is considered to be handling it.
  private readonly ownerActiveUntil = new Map<string, number>();

  constructor(
    private readonly transport: WhatsAppTransport,
    private readonly brainClient: BrainClient,
    options: ProcessorOptions = {},
  ) {
    this.brainRetryDelaysMs = options.brainRetryDelaysMs ?? [1_000, 3_000];
    this.sendRetryDelaysMs = options.sendRetryDelaysMs ?? [2_000];
    this.reconnectDelaysMs = options.reconnectDelaysMs ?? RECONNECT_DELAYS_MS;
    this.mergeWindowMs = options.mergeWindowMs ?? 2_500;
    this.maxMergeWaitMs = options.maxMergeWaitMs ?? 6_000;
    this.sendPauseMs = options.sendPauseMs ?? 900;
    this.mediaOrigin = options.mediaOrigin?.replace(/\/$/, "") || undefined;
    this.sleep = options.sleep ?? defaultSleep;
    this.logger = options.logger ?? silentLogger;
    this.onWaiting = options.onWaiting ?? (() => undefined);
  }

  // Resolves once the burst this message belongs to has been answered.
  enqueue(message: TransportMessage): Promise<void> {
    if (message.fromMe || message.isGroup || NON_CUSTOMER_CHAT.test(message.chatId)) return Promise.resolve();
    if (!message.text?.trim() && !message.media && !message.voice && !message.unopened) return Promise.resolve();

    // Customers split one thought over several quick messages; answering each one separately talks over them.
    const batch = this.pendingBatches.get(message.chatId) ?? this.openBatch(message.chatId);
    batch.parts.push({ message, said: message.voice && this.writeDown(message.id, message.voice) });
    clearTimeout(batch.timer);
    if (message.media) {
      // A photo is usually what the burst was leading up to: answer now, with the texts before it as context.
      this.flush(message.chatId);
    } else if (batch.parts.length >= MAX_BATCH_MESSAGES) {
      this.flush(message.chatId);
    } else if (!batch.waiting) {
      const wait = Math.min(this.mergeWindowMs, batch.openedAt + this.maxMergeWaitMs - Date.now());
      batch.timer = setTimeout(() => this.flushWhenIdle(message.chatId), Math.max(0, wait));
    }
    return batch.done;
  }

  // While the chat's previous turn is still being answered, keep collecting: everything the customer
  // added meanwhile is answered together in one follow-up turn instead of several back-to-back replies.
  private flushWhenIdle(chatId: string): void {
    const batch = this.pendingBatches.get(chatId);
    if (!batch) return;
    const inFlight = this.chatQueues.get(chatId);
    if (!inFlight) {
      this.flush(chatId);
      return;
    }
    if (batch.waiting) return;
    batch.waiting = true;
    void inFlight.finally(() => {
      batch.waiting = false;
      if (this.pendingBatches.get(chatId) === batch) this.flushWhenIdle(chatId);
    });
  }

  private ownerActive(chatId: string): boolean {
    return (this.ownerActiveUntil.get(chatId) ?? 0) > Date.now();
  }

  // Resolves once every received message has been answered; used for graceful shutdown.
  async drain(): Promise<void> {
    this.draining = true;
    // Gone with this process: better ask them to type it.
    for (const kept of [...this.keptVoice]) this.giveUpOn(kept);
    while (this.pendingBatches.size > 0 || this.chatQueues.size > 0) {
      for (const chatId of [...this.pendingBatches.keys()]) this.flush(chatId);
      await Promise.allSettled([...this.chatQueues.values()]);
    }
  }

  // The owner typed in a chat. The brain records it and pauses the bot there; if the report is lost the bot
  // keeps answering over the owner, so it gets the same retries as other brain calls. Never throws.
  async reportOwnerMessage(message: TransportOwnerMessage): Promise<void> {
    const until = Date.now() + OWNER_QUIET_MS;
    if (this.ownerActiveUntil.size > 5_000) this.ownerActiveUntil.clear();
    for (const chatId of [message.chatId, ...message.alternateChatIds]) this.ownerActiveUntil.set(chatId, until);
    const ownerMessage = {
      messageId: message.id,
      chatId: message.chatId,
      alternateChatIds: message.alternateChatIds.slice(0, 3),
      occurredAt: message.occurredAt,
      type: message.type,
      text: message.text?.slice(0, MAX_TEXT_LENGTH) || undefined,
    };
    try {
      await withRetry(() => this.brainClient.reportOwnerMessage(ownerMessage), this.brainRetryDelaysMs, this.sleep);
    } catch (error) {
      this.logger.error({ chatId: redact(message.chatId), error: describe(error) }, "Owner message report failed");
    }
  }

  // The AI may answer now what had to wait. Returns how long to leave it alone when it still can't.
  answerWaiting(chatId: string): Promise<number | undefined> {
    return this.inChatQueue(chatId, async () => {
      // They are writing right now: the answer to that takes along what waits.
      if (this.pendingBatches.has(chatId)) return undefined;
      const { actions, waitMs } = await this.brainClient.answerWaiting(chatId);
      if (actions.length) {
        const typing = this.startTyping(chatId);
        try {
          await this.report(await this.deliver(actions, typing), chatId);
        } finally {
          await typing.stop();
        }
      }
      return waitMs;
    });
  }

  private openBatch(chatId: string): Batch {
    let settle!: () => void;
    const done = new Promise<void>((resolve) => {
      settle = () => resolve();
    });
    const batch: Batch = { parts: [], openedAt: Date.now(), done, settle };
    this.pendingBatches.set(chatId, batch);
    return batch;
  }

  private flush(chatId: string): void {
    const batch = this.pendingBatches.get(chatId);
    if (!batch) return;
    this.pendingBatches.delete(chatId);
    clearTimeout(batch.timer);

    void this.inChatQueue(chatId, () => this.process(batch.parts))
      .catch((error: unknown) => this.logger.error({ chatId: redact(chatId), error: describe(error) }, "Message processing failed"))
      .then(batch.settle);
  }

  // One queue per chat keeps its turns in order; different chats run concurrently.
  private inChatQueue<T>(chatId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.chatQueues.get(chatId) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(task);
    const settled: Promise<void> = result
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => {
        if (this.chatQueues.get(chatId) === settled) this.chatQueues.delete(chatId);
      });
    this.chatQueues.set(chatId, settled);
    return result;
  }

  private async process(burst: readonly Part[]): Promise<void> {
    const { chatId } = burst[0]!.message;
    // The owner is chatting here: don't show the bot "typing…" over them (the brain decides silence).
    const typing = this.ownerActive(chatId) ? noTyping : this.startTyping(chatId);
    let acknowledgements: DeliveryAcknowledgement[];
    try {
      acknowledgements = await this.answer(await this.withoutKept(burst), typing);
    } finally {
      await typing.stop();
    }
    await this.report(acknowledgements, chatId);
  }

  private async answer(parts: readonly Part[], typing: Typing): Promise<DeliveryAcknowledgement[]> {
    if (!parts.length) return [];
    // The latest message speaks for the burst: its id is the event id, and only it can carry a photo.
    const latest = parts[parts.length - 1]!.message;
    let image: Buffer | undefined;

    if (latest.media) {
      const bytes = Buffer.from(latest.media.dataBase64, "base64");
      if (ALLOWED_IMAGE_TYPES.has(latest.media.mimeType) && bytes.byteLength > 0 && bytes.byteLength <= MAX_MEDIA_BYTES) {
        image = bytes;
      } else if (!parts.some(({ message }) => message.text?.trim() || message.voice || message.unopened)) {
        this.logger.warn({ messageId: latest.id, mimeType: latest.media.mimeType, bytes: bytes.byteLength }, "Unsupported media ignored");
        return [];
      }
    }

    const actions = await this.askBrain(latest, await wordsOf(parts), image);
    // The brain answers the customer again (the owner pressed "Resume bot"): the gateway stops holding back.
    if (actions?.some((action) => action.recipientChatId === latest.chatId)) this.ownerActiveUntil.delete(latest.chatId);
    return actions ? this.deliver(actions, typing) : [];
  }

  private async report(acknowledgements: DeliveryAcknowledgement[], chatId: string): Promise<void> {
    if (!acknowledgements.length) return;
    try {
      await withRetry(() => this.brainClient.reportDeliveries(acknowledgements), this.brainRetryDelaysMs, this.sleep);
    } catch (error) {
      this.logger.warn({ chatId: redact(chatId), error: describe(error) }, "Delivery report failed");
    }
  }

  // The burst without the voice notes that the AI can't write down yet: those come later, as messages of their own.
  private async withoutKept(burst: readonly Part[]): Promise<Part[]> {
    const parts: Part[] = [];
    for (const part of burst) {
      const waitMs = (await part.said)?.waitMs;
      if (!waitMs || !this.keepVoice(part.message, waitMs)) parts.push(part);
    }
    return parts;
  }

  private keepVoice(message: TransportMessage, waitMs: number): boolean {
    if (this.draining || this.keptVoice.size >= MAX_KEPT_VOICE_NOTES || this.ownerActive(message.chatId)) return false;
    const kept: KeptVoice = { message, until: Date.now() + KEEP_VOICE_MS, pauseMs: waitMs };
    this.keptVoice.add(kept);
    this.tryLater(kept);
    return true;
  }

  private tryLater(kept: KeptVoice): void {
    kept.timer = setTimeout(() => void this.tryVoiceAgain(kept), kept.pauseMs);
  }

  private async tryVoiceAgain(kept: KeptVoice): Promise<void> {
    const { message } = kept;
    // The owner listens to it themselves; the brain only notes that it came.
    if (this.ownerActive(message.chatId)) return this.giveUpOn(kept);
    const heard = await this.writeDown(message.id, message.voice!);
    if (!this.keptVoice.has(kept)) return;
    if (heard.waitMs && Date.now() + kept.pauseMs < kept.until) {
      kept.pauseMs = Math.min(kept.pauseMs * 2, LONGEST_VOICE_PAUSE_MS);
      return this.tryLater(kept);
    }
    this.answerVoice(kept, heard.said);
  }

  private giveUpOn(kept: KeptVoice): void {
    this.answerVoice(kept, null);
  }

  private answerVoice(kept: KeptVoice, said: string | null): void {
    clearTimeout(kept.timer);
    this.keptVoice.delete(kept);
    const { message } = kept;
    void this.inChatQueue(message.chatId, () => this.process([{ message, said: Promise.resolve({ said }) }])).catch((error: unknown) =>
      this.logger.error({ chatId: redact(message.chatId), error: describe(error) }, "Message processing failed"),
    );
  }

  // Returns the brain's actions, or undefined when the customer got the fallback reply instead.
  private async askBrain(latest: TransportMessage, words: Words, image: Buffer | undefined): Promise<OutboundAction[] | undefined> {
    let media: InboundMessage["media"];
    let { unopened } = words;
    if (image) {
      try {
        media = await this.uploadImage(latest, image);
      } catch (error) {
        this.logger.warn({ messageId: latest.id, error: describe(error) }, "Image upload failed");
        // The brain says so and asks the team to look at it on the phone.
        unopened = latest.fromVideo ? "video" : "photo";
      }
    }

    const inbound = InboundMessageSchema.parse({
      eventId: latest.id,
      messageId: latest.id,
      chatId: latest.chatId,
      displayName: latest.displayName,
      phoneNumber: latest.phoneNumber,
      occurredAt: latest.occurredAt,
      type: media ? "image" : "text",
      text: words.text,
      media,
      spoken: words.spoken,
      fromVideo: media && latest.fromVideo,
      unopened,
      quoted: words.quoted.length ? words.quoted : undefined,
      canWait: true,
    });

    let attempts = 0;
    try {
      // The brain dedupes by event ID, so retrying after a lost response cannot create a second agent run.
      const result = await withRetry(
        () => {
          attempts += 1;
          return this.brainClient.processMessage(inbound);
        },
        this.brainRetryDelaysMs,
        this.sleep,
      );
      if (result.waitMs) {
        this.onWaiting(result.waitMs);
        return result.actions;
      }
      // A retry that comes back "duplicate" with nothing to send means the brain answered an earlier attempt
      // whose response we never got: the customer would otherwise hear nothing at all.
      if (result.duplicate && result.actions.length === 0 && attempts > 1) {
        this.logger.warn({ messageId: latest.id }, "Brain response lost; sending fallback");
        await this.sendFallback(latest.chatId);
        return undefined;
      }
      return result.actions;
    } catch (error) {
      this.logger.error({ messageId: latest.id, error: describe(error) }, "Brain unavailable, sending fallback");
      await this.sendFallback(latest.chatId);
      return undefined;
    }
  }

  private async deliver(actions: readonly OutboundAction[], typing: Typing): Promise<DeliveryAcknowledgement[]> {
    const acknowledgements: DeliveryAcknowledgement[] = [];
    let previousRecipient: string | undefined;

    for (const action of actions) {
      let send: () => Promise<string>;
      if (action.type === "text") {
        send = () => this.transport.sendText(action.recipientChatId, action.text);
      } else if (!action.url) {
        acknowledgements.push({ actionId: action.actionId, status: "failed", errorCode: "unsupported_action" });
        continue;
      } else if (!isProductImageUrl(action.url, this.mediaOrigin)) {
        acknowledgements.push({ actionId: action.actionId, status: "failed", errorCode: "invalid_media_url" });
        continue;
      } else {
        const url = action.url;
        send = () => this.transport.sendImage(action.recipientChatId, url, action.caption);
      }

      if (action.recipientChatId === previousRecipient) {
        // Several messages landing at once read like a bot; a short typing pause reads like a person.
        await typing.show(action.recipientChatId);
        await this.sleep(this.sendPauseMs);
      }
      previousRecipient = action.recipientChatId;

      try {
        const providerMessageId = await this.sendSafely(send);
        acknowledgements.push({ actionId: action.actionId, status: "sent", ...(providerMessageId ? { providerMessageId: providerMessageId.slice(0, 180) } : {}) });
      } catch (error) {
        this.logger.error({ actionId: action.actionId, error: describe(error) }, "WhatsApp send failed");
        acknowledgements.push({ actionId: action.actionId, status: "failed", errorCode: "send_failed" });
        // A product photo that can't be sent still owes the customer its name, price and sizes. Only when it
        // certainly didn't go out: after WhatsApp took it, the caption would arrive twice.
        if (action.type === "image" && action.caption && error instanceof NotSentError) {
          await this.transport.sendText(action.recipientChatId, action.caption).catch((textError: unknown) =>
            this.logger.warn({ actionId: action.actionId, error: describe(textError) }, "Caption fallback failed"),
          );
        }
      }
    }
    return acknowledgements;
  }

  // Only failures before WhatsApp took the message are retried; retrying anything else risks a duplicate. While
  // WhatsApp reconnects the reply waits for it, so one written in that moment isn't lost.
  private sendSafely(send: () => Promise<string>): Promise<string> {
    const offline = (error: unknown) => error instanceof NotSentError && error.offline;
    return withRetry(
      () => withRetry(send, this.reconnectDelaysMs, this.sleep, offline),
      this.sendRetryDelaysMs,
      this.sleep,
      (error) => error instanceof NotSentError && !error.offline,
    );
  }

  // Shows "typing…" in the customer's chat from the start of a turn until its last message is out.
  private startTyping(chatId: string): Typing {
    const shownIn = new Set<string>();
    let latest: Promise<void> = Promise.resolve();
    const show = (target: string) => {
      shownIn.add(target);
      latest = this.transport.setTyping(target, true).catch(() => undefined);
      return latest;
    };
    void show(chatId);
    const refresh = setInterval(() => void show(chatId), TYPING_REFRESH_MS);
    return {
      show,
      stop: async () => {
        clearInterval(refresh);
        // A refresh still in flight must not bring the indicator back after it was cleared.
        await latest;
        await Promise.all([...shownIn].map((target) => this.transport.setTyping(target, false).catch(() => undefined)));
      },
    };
  }

  // The words of a voice note. Never throws: without them, the brain asks the customer to type it and the team to listen.
  private async writeDown(messageId: string, { mimeType, dataBase64 }: GatewayMedia): Promise<Said> {
    try {
      return await withRetry(() => this.brainClient.writeDown({ messageId, mimeType, dataBase64 }), this.brainRetryDelaysMs, this.sleep);
    } catch (error) {
      this.logger.warn({ messageId, error: describe(error) }, "Voice note not written down");
      return { said: null };
    }
  }

  private async uploadImage(message: TransportMessage, bytes: Buffer): Promise<InboundMessage["media"]> {
    const uploadRequest = MediaUploadRequestSchema.parse({
      messageId: message.id,
      chatId: message.chatId,
      mimeType: message.media!.mimeType,
      sizeBytes: bytes.byteLength,
      fileName: message.media!.fileName?.slice(0, 180) || undefined,
    });
    const grant = await withRetry(() => this.brainClient.createMediaUpload(uploadRequest), this.brainRetryDelaysMs, this.sleep);
    await withRetry(() => this.brainClient.uploadMedia(grant, bytes, uploadRequest.mimeType), this.brainRetryDelaysMs, this.sleep);
    return { objectPath: grant.objectPath, mimeType: uploadRequest.mimeType, sizeBytes: uploadRequest.sizeBytes, fileName: uploadRequest.fileName };
  }

  private async sendFallback(chatId: string): Promise<void> {
    // The owner is handling this chat; an automated "temporary problem" would land in their conversation.
    if (this.ownerActive(chatId)) return;
    try {
      await this.sendSafely(() => this.transport.sendText(chatId, FALLBACK_REPLY));
    } catch (error) {
      this.logger.error({ chatId: redact(chatId), error: describe(error) }, "Fallback send failed");
    }
  }
}

// A burst's words in arrival order, typed (a photo's caption included) or said, as one message the brain answers in one turn.
async function wordsOf(parts: readonly Part[]): Promise<Words> {
  const said = await Promise.all(parts.map(async (part) => (await part.said)?.said));
  const words = parts.flatMap(({ message }, index) => [said[index]?.trim(), message.text?.trim()]).filter(Boolean);
  return {
    text: words.join("\n").slice(0, MAX_TEXT_LENGTH) || undefined,
    spoken: said.some(Boolean) || undefined,
    unopened: parts.flatMap(({ message }, index) => (message.voice && !said[index] ? "voice" : (message.unopened ?? []))).at(-1),
    quoted: [...new Set(parts.flatMap(({ message }) => message.quotedText ?? []))].slice(-3),
  };
}

function isProductImageUrl(value: string, origin?: string): boolean {
  try {
    const url = new URL(value);
    // The resolved path must start with the public product-images prefix ("../" tricks are resolved by URL).
    // Plain http only from this machine: the local database in development (packages/contracts isLocalHttpUrl).
    if ((url.protocol !== "https:" && !isLocalHttpUrl(value)) || !url.pathname.startsWith(PRODUCT_IMAGE_PATH)) return false;
    return !origin || url.origin === origin;
  } catch {
    return false;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

// Keep logs useful without storing full phone numbers.
export function redact(chatId: string): string {
  return chatId.replace(/^(\d{4})\d+(\d{2})@/, "$1…$2@");
}
