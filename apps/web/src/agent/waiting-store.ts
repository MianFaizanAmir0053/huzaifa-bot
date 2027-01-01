import type { SupabaseClient } from "@supabase/supabase-js";
import { InboundMessageSchema, type InboundMessage } from "@huzaifa/contracts";
import type { ConversationState, IngestResult } from "../catalog/repository";
import { TELL_TEAM_AFTER_MS, TELL_TEAM_AGAIN_MS, turnsOf, type Held, type Taken, type Waiting, type WaitingStore } from "./waiting";

// The messages that wait for the AI are kept with the bot's runs (agent_runs): a run that still has to happen. So they
// outlast a restart of the gateway, and go with the customer when that is deleted.
//   waiting -> answering -> answered_later, or waiting again
//   waiting -> left_to_team (somebody of the team wrote first), or waited_too_long
export const STILL_WAITING = ["waiting", "answering"] as const;
export const WAITED = [...STILL_WAITING, "answered_later", "left_to_team", "waited_too_long"] as const;

// An answer takes up to 40 seconds (orchestrator.ts). One that was taken longer ago was never finished.
const TAKEN_FOR_MS = 90_000;
// Nobody wants an answer after that long, and it says so to the team meanwhile.
const LONGEST_WAIT_MS = 24 * 60 * 60_000;
const MAX_ROWS = 200;

type Kept = { message: InboundMessage; tries: number; takenAt?: string; toldTeamAt?: string };
type Row = { id: string; conversation_id: string; inbound_message_id: string | null; outcome: string; created_at: string; candidate_scores: { waiting?: Kept } & Record<string, unknown> };
type One = Waiting & { conversationId: string; row: Row };

const COLUMNS = "id, conversation_id, inbound_message_id, outcome, created_at, candidate_scores";

export type WaitingCustomer = { chatId: string; name: string | null; phone: string | null };

export class SupabaseWaitingStore implements WaitingStore {
  constructor(
    private readonly client: SupabaseClient,
    private readonly now: () => number = Date.now,
  ) {}

  async keep({ conversationId, messageId, message, promptVersion, errorCode, attempts, latencyMs }: Held): Promise<boolean> {
    const waiting: Kept = { message, tries: 1 };
    const { error } = await this.client.from("agent_runs").insert({
      conversation_id: conversationId,
      inbound_message_id: messageId ?? null,
      prompt_version: promptVersion,
      model: "none",
      candidate_product_ids: [],
      candidate_scores: { waiting, attempts },
      outcome: "waiting",
      latency_ms: Math.max(0, Math.round(latencyMs)),
      error_code: errorCode,
    });
    if (error) console.error("A message that has to wait for the AI was not kept", { conversationId, error: error.message });
    return !error;
  }

  async takeWith(conversationId: string, message: InboundMessage): Promise<Taken> {
    const waiting = await this.inChat(conversationId);
    if (!waiting.length) return { turn: [], later: [] };
    // The last turn, unless it has a picture and so does the new message: a turn has one.
    const turn = turnsOf([...waiting.filter((one) => this.isFree(one)), { message } as One]).at(-1)!.slice(0, -1);
    return this.take(turn, waiting);
  }

  async takeNext(chatId: string): Promise<(Taken & { ingested: IngestResult }) | null> {
    const { data: contact, error } = await this.client.from("contacts").select("*").eq("whatsapp_chat_id", chatId).maybeSingle<ContactRow>();
    if (error) throw error;
    if (!contact) return null;
    const { data: conversation, error: conversationError } = await this.client
      .from("conversations")
      .select("id, state, active_product_id, summary")
      .eq("contact_id", contact.id)
      .maybeSingle<{ id: string; state: ConversationState; active_product_id: string | null; summary: string | null }>();
    if (conversationError) throw conversationError;
    if (!conversation) return null;
    const waiting = await this.inChat(conversation.id);
    const [next] = turnsOf(waiting.filter((one) => this.isFree(one)));
    if (!next) return null;
    const taken = await this.take(next, waiting);
    if (!taken.turn.length) return null;

    const messages = () => this.client.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", conversation.id);
    const [{ count: total }, { count: inbound }] = await Promise.all([messages(), messages().eq("direction", "inbound")]);
    const unseen = taken.turn.length + taken.later.length;
    return {
      ...taken,
      ingested: {
        duplicate: false,
        conversation: { id: conversation.id, state: conversation.state, activeProductId: conversation.active_product_id, summary: conversation.summary },
        contact: {
          displayName: contact.display_name,
          customerName: contact.customer_name,
          location: contact.location,
          preferredLanguage: contact.preferred_language,
          phoneNumber: contact.phone_number ?? null,
        },
        inboundMessageId: taken.turn.at(-1)!.messageId ?? undefined,
        // Nothing but what waits: they have never had an answer.
        firstContact: total === unseen,
        recentInboundCount: 1,
        totalMessages: total ?? undefined,
        inboundTotal: inbound ?? undefined,
      },
    };
  }

  async again(turn: readonly Waiting[], attempts: readonly string[]): Promise<void> {
    await this.put(turn, "waiting", (row, kept) => ({ ...row.candidate_scores, attempts, waiting: { ...kept, tries: kept.tries + 1, takenAt: undefined } }));
  }

  async giveBack(turn: readonly Waiting[]): Promise<void> {
    await this.put(turn, "waiting", (row, kept) => ({ ...row.candidate_scores, waiting: { ...kept, takenAt: undefined } }));
  }

  // The words stay with the messages; the copy here goes.
  async done(turn: readonly Waiting[], by: "bot" | "team" | "nobody"): Promise<void> {
    const outcome = by === "bot" ? "answered_later" : by === "team" ? "left_to_team" : "waited_too_long";
    await this.put(turn, outcome, (row, kept) => ({ ...row.candidate_scores, waiting: { tries: kept.tries } }));
  }

  async isWaiting(eventId: string): Promise<boolean> {
    const { count, error } = await this.client
      .from("agent_runs")
      .select("id", { count: "exact", head: true })
      .in("outcome", STILL_WAITING)
      .eq("candidate_scores->waiting->message->>eventId", eventId);
    return !error && (count ?? 0) > 0;
  }

  // The chats to answer, those tried least often first: one that always fails mustn't keep the others waiting.
  async chats(): Promise<string[]> {
    const all = await this.load();
    const old = all.filter((one) => this.now() - Date.parse(one.since) > LONGEST_WAIT_MS);
    if (old.length) await this.done(old, "nobody");
    const free = all.filter((one) => !old.includes(one) && this.isFree(one)).sort((a, b) => a.tries - b.tries || a.since.localeCompare(b.since));
    return [...new Set(free.map(({ message }) => message.chatId))].slice(0, 50);
  }

  // Customers the team should hear of now, as they have waited a while. They are noted, so each is told of once.
  async toTellTeam(): Promise<WaitingCustomer[]> {
    const all = await this.load();
    const told = all.flatMap(({ row }) => row.candidate_scores.waiting?.toldTeamAt ?? []);
    if (told.some((at) => this.now() - Date.parse(at) < TELL_TEAM_AGAIN_MS)) return [];
    const long = all.filter(({ since, row }) => !row.candidate_scores.waiting?.toldTeamAt && this.now() - Date.parse(since) >= TELL_TEAM_AFTER_MS);
    if (!long.length) return [];
    const { data, error } = await this.client
      .from("conversations")
      .select("id, state, contacts(*)")
      .in("id", [...new Set(long.map(({ conversationId }) => conversationId))])
      .returns<{ id: string; state: ConversationState; contacts: ContactRow }[]>();
    if (error) throw error;
    const toldTeamAt = new Date(this.now()).toISOString();
    for (const { row } of long) {
      const kept = row.candidate_scores.waiting!;
      await this.client.from("agent_runs").update({ candidate_scores: { ...row.candidate_scores, waiting: { ...kept, toldTeamAt } } }).eq("id", row.id).eq("outcome", row.outcome);
    }
    // Where the bot is off, the team is there already.
    return data.filter(({ state }) => state !== "human_active").map(({ contacts: contact }) => ({
      chatId: contact.whatsapp_chat_id,
      name: contact.customer_name || contact.display_name,
      phone: contact.phone_number || (contact.whatsapp_chat_id.endsWith("@c.us") ? contact.whatsapp_chat_id.slice(0, -5) : null),
    }));
  }

  // Only the one that changes a row from waiting to answering has it.
  private async take(turn: readonly One[], all: readonly One[]): Promise<Taken> {
    const since = all[0]!.since;
    if (await this.teamWrote(all[0]!.conversationId, since)) {
      await this.done(all, "team");
      return { turn: [], later: [] };
    }
    const takenAt = new Date(this.now()).toISOString();
    const mine: One[] = [];
    for (const one of turn) {
      const scores = { ...one.row.candidate_scores, waiting: { ...one.row.candidate_scores.waiting!, takenAt } };
      let update = this.client.from("agent_runs").update({ candidate_scores: scores, outcome: "answering" }).eq("id", one.id).eq("outcome", one.row.outcome);
      // One that was never finished: nobody else may have taken it again meanwhile.
      const before = one.row.candidate_scores.waiting?.takenAt;
      if (one.row.outcome === "answering" && before) update = update.eq("candidate_scores->waiting->>takenAt", before);
      const { data, error } = await update.select("id");
      if (error) throw error;
      if (data.length) mine.push({ ...one, row: { ...one.row, outcome: "answering", candidate_scores: scores } });
    }
    return { turn: mine, later: all.filter(({ id }) => !mine.some((one) => one.id === id)).map(({ messageId }) => messageId) };
  }

  // They have taken over, or wrote while it waited.
  private async teamWrote(conversationId: string, since: string): Promise<boolean> {
    const [{ data: conversation, error }, { count, error: countError }] = await Promise.all([
      this.client.from("conversations").select("state").eq("id", conversationId).maybeSingle<{ state: ConversationState }>(),
      this.client.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", conversationId).eq("source", "human").gte("created_at", since),
    ]);
    if (error ?? countError) throw error ?? countError;
    return conversation?.state === "human_active" || (count ?? 0) > 0;
  }

  private isFree({ row }: One): boolean {
    const takenAt = row.candidate_scores.waiting?.takenAt;
    return row.outcome === "waiting" || !takenAt || this.now() - Date.parse(takenAt) > TAKEN_FOR_MS;
  }

  private inChat(conversationId: string): Promise<One[]> {
    return this.load(conversationId);
  }

  private async load(conversationId?: string): Promise<One[]> {
    const all = this.client.from("agent_runs").select(COLUMNS).in("outcome", STILL_WAITING);
    const { data, error } = await (conversationId ? all.eq("conversation_id", conversationId) : all).order("created_at", { ascending: true }).limit(MAX_ROWS).returns<Row[]>();
    if (error) throw error;
    return data.flatMap((row) => {
      const kept = row.candidate_scores.waiting;
      const message = InboundMessageSchema.safeParse(kept?.message);
      return kept && message.success ? [{ id: row.id, messageId: row.inbound_message_id, message: message.data, tries: kept.tries, since: row.created_at, conversationId: row.conversation_id, row }] : [];
    });
  }

  private async put(turn: readonly Waiting[], outcome: string, scores: (row: Row, kept: Kept) => Record<string, unknown>): Promise<void> {
    for (const one of turn as readonly One[]) {
      const { error } = await this.client.from("agent_runs").update({ outcome, candidate_scores: scores(one.row, one.row.candidate_scores.waiting!) }).eq("id", one.id);
      if (error) throw error;
    }
  }
}

type ContactRow = {
  id: string;
  whatsapp_chat_id: string;
  display_name: string | null;
  customer_name: string | null;
  location: string | null;
  preferred_language: "en" | "ur" | "roman_ur" | null;
  phone_number?: string | null;
};
