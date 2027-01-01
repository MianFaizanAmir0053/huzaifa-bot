import { AutoRefresh } from "../_components/auto-refresh";
import { ChatFrame } from "./chat-frame";
import { ChatList } from "./chat-list";
import { requireAdmin } from "@/auth/admin";
import { getRecentProblems, listChats } from "@/conversations/admin-queries";

export default async function ConversationsLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const [{ chats, more }, { failedDeliveries, aiErrors, throttled }] = await Promise.all([listChats(), getRecentProblems()]);
  const problems = [
    failedDeliveries ? `Replies that didn't go out: ${failedDeliveries}. Check the WhatsApp page.` : null,
    aiErrors ? `Times the AI failed: ${aiErrors}. The bot answered with simple rules. Check the AI key.` : null,
    throttled ? `Messages skipped because someone sent too many at once: ${throttled}.` : null,
  ].filter((problem) => problem !== null);
  return (
    <>
      <AutoRefresh />
      <ChatFrame list={<ChatList chats={chats} more={more} problems={problems} />}>{children}</ChatFrame>
    </>
  );
}
