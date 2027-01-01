import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sendReply, setBot } from "../actions";
import { ChatView } from "../chat-view";
import { requireAdmin } from "@/auth/admin";
import { getConversation } from "@/conversations/admin-queries";
import { viewOf } from "@/conversations/views";
import { listConversationOrders } from "@/orders/admin-queries";

export const metadata: Metadata = { title: "Conversation" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ConversationPage({ params, searchParams }: Props) {
  await requireAdmin();
  const [{ id }, { view }] = await Promise.all([params, searchParams]);
  const [conversation, orders] = await Promise.all([getConversation(id), listConversationOrders(id).catch(() => [])]);
  if (!conversation) notFound();
  const from = viewOf(typeof view === "string" ? view : null);
  return <ChatView conversation={conversation} orders={orders} backTo={`/admin/conversations${from ? `?view=${from}` : ""}`} setBot={setBot.bind(null, id)} reply={sendReply.bind(null, id)} />;
}
