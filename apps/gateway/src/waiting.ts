import type { BrainClient } from "./brain-client.js";
import type { MessageProcessor, ProcessorLogger } from "./processor.js";
import { BrainRequestError } from "./retry.js";

// Answers that wait for the AI: its limit was reached, or it was overloaded, when the customer wrote. The brain keeps
// them; it has no clock of its own, so the gateway asks for them again.

export type WaitingOptions = {
  // Nothing can be sent before WhatsApp is connected.
  ready: () => boolean;
  logger: ProcessorLogger;
  // Without a word from the brain, how often to ask: after a restart nobody here knows who waits.
  idleMs?: number;
  firstMs?: number;
  notReadyMs?: number;
};

export class WaitingAnswers {
  private timer: NodeJS.Timeout | undefined;
  private dueAt = Infinity;
  private asking = false;
  private stopped = false;

  constructor(
    private readonly brain: Pick<BrainClient, "waitingChats">,
    private readonly processor: Pick<MessageProcessor, "answerWaiting">,
    private readonly options: WaitingOptions,
  ) {}

  start(): void {
    this.askIn(this.options.firstMs ?? 15_000);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  // Ask in that long at the latest.
  askIn(ms: number): void {
    const at = Date.now() + ms;
    if (this.stopped || at >= this.dueAt) return;
    this.dueAt = at;
    if (this.asking) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.ask(), ms);
  }

  private async ask(): Promise<void> {
    this.asking = true;
    this.dueAt = Infinity;
    let next = this.options.idleMs ?? 10 * 60_000;
    try {
      next = Math.min(next, this.options.ready() ? await this.answerAll(next) : (this.options.notReadyMs ?? 30_000));
    } catch (error) {
      // A website that doesn't know of this yet keeps nothing waiting.
      if (!(error instanceof BrainRequestError && error.status === 404)) {
        next = Math.min(next, 60_000);
        this.options.logger.warn({ error: error instanceof Error ? error.message : String(error) }, "Waiting answers not fetched");
      }
    }
    this.asking = false;
    const wanted = Math.max(0, Math.min(next, this.dueAt - Date.now()));
    this.dueAt = Infinity;
    this.askIn(wanted);
  }

  // How long until the next time. One after the other: together they would reach the AI's limit again at once.
  private async answerAll(idleMs: number): Promise<number> {
    for (const chatId of await this.brain.waitingChats()) {
      if (this.stopped) break;
      const waitMs = await this.processor.answerWaiting(chatId);
      // The AI still can't, so the others needn't try either. The brain names another one first next time.
      if (waitMs) return waitMs;
    }
    return idleMs;
  }
}
