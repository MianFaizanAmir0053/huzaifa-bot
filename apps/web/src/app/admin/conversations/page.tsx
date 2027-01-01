import type { Metadata } from "next";
import { requireAdmin } from "@/auth/admin";

export const metadata: Metadata = { title: "Conversations" };

// The list is in the layout. This is the space beside it until a chat is open, where there is room for one.
export default async function ConversationsPage() {
  await requireAdmin();
  return <p className="m-auto px-6 text-center text-sm text-muted-foreground">Pick a chat on the left to read it and reply.</p>;
}
