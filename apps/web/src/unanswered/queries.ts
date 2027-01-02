import type { SupabaseClient } from "@supabase/supabase-js";
import { answerTo, type Ask, type Written } from "./list";
import { fromReason, readUnanswered } from "./record";

// What customers asked in the last months and the bot couldn't answer, with what the team wrote to them after that.

const DAYS = 90;
const MAX_ROWS = 1_000;
// Ids in one address.
const AT_ONCE = 100;
// A request for the team is made right before its run is recorded.
const SAME_TURN_MS = 5 * 60 * 1_000;

type RunRow = { conversation_id: string; created_at: string; unanswered: unknown; messages: { text_content: string | null } | null };
type HandoffRow = { conversation_id: string; reason: string | null; requested_at: string };
type MessageRow = { conversation_id: string; direction: string; source: string; text_content: string | null; occurred_at: string };

const inParts = <T,>(all: readonly T[]): T[][] => Array.from({ length: Math.ceil(all.length / AT_ONCE) }, (_, at) => all.slice(at * AT_ONCE, (at + 1) * AT_ONCE));

export async function loadAsks(client: SupabaseClient, now = new Date()): Promise<Ask[]> {
  const since = new Date(now.getTime() - DAYS * 24 * 60 * 60 * 1_000).toISOString();
  const [runs, handoffs] = await Promise.all([
    client
      .from("agent_runs")
      .select("conversation_id, created_at, unanswered:candidate_scores->unanswered, messages(text_content)")
      .not("candidate_scores->unanswered", "is", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS)
      .returns<RunRow[]>(),
    client.from("handoffs").select("conversation_id, reason, requested_at").gte("requested_at", since).order("requested_at", { ascending: false }).limit(MAX_ROWS).returns<HandoffRow[]>(),
  ]);
  if (runs.error) throw new Error(`Could not load the questions: ${runs.error.message}`);
  if (handoffs.error) throw new Error(`Could not load the requests for the team: ${handoffs.error.message}`);

  const recorded = runs.data.map((row) => ({ at: row.created_at, conversationId: row.conversation_id, words: row.messages?.text_content?.trim() || null, items: readUnanswered(row.unanswered) })).filter(({ items }) => items.length);
  // From before the bot kept its questions: what it asked the team then.
  const ofSameTurn = (row: HandoffRow) => recorded.some((ask) => ask.conversationId === row.conversation_id && Math.abs(Date.parse(ask.at) - Date.parse(row.requested_at)) <= SAME_TURN_MS);
  const earlier = handoffs.data.flatMap((row) => {
    const items = ofSameTurn(row) ? [] : fromReason(row.reason ?? "");
    return items.length ? [{ at: row.requested_at, conversationId: row.conversation_id, words: null, items }] : [];
  });
  const asks = [...recorded, ...earlier];
  if (!asks.length) return [];

  const parts = await Promise.all(
    inParts([...new Set(asks.map(({ conversationId }) => conversationId))]).map((ids) =>
      client
        .from("messages")
        .select("conversation_id, direction, source, text_content, occurred_at")
        .in("conversation_id", ids)
        .or("source.eq.human,direction.eq.inbound")
        .gte("occurred_at", since)
        .order("occurred_at", { ascending: false })
        .limit(MAX_ROWS)
        .returns<MessageRow[]>(),
    ),
  );
  const messages = parts.flatMap(({ data, error }) => {
    if (error) throw new Error(`Could not load the chats of the questions: ${error.message}`);
    return data;
  });
  const written: Written[] = messages.filter(({ source }) => source === "human").map((row) => ({ at: row.occurred_at, conversationId: row.conversation_id, text: row.text_content }));
  // The latest first: what they had just written when the team was called in.
  const lastWords = (ask: { at: string; conversationId: string }) =>
    messages.find((row) => row.direction === "inbound" && row.conversation_id === ask.conversationId && Date.parse(row.occurred_at) <= Date.parse(ask.at))?.text_content?.trim() || null;
  return asks.map((ask) => ({ ...ask, words: ask.words ?? lastWords(ask), answer: answerTo(ask, written) }));
}
