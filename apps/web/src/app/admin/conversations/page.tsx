import { AlertTriangle, CircleCheck } from "lucide-react";
import { AutoRefresh } from "../_components/auto-refresh";
import { NavLink, NavTab, NavTabs } from "../_components/nav-link";
import { requireAdmin } from "@/auth/admin";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { getRecentProblems, listConversations } from "@/conversations/admin-queries";

const stateLabels = { bot_active: "Bot", handoff_requested: "Waiting", human_active: "Human" } as const;
const stateVariants = { bot_active: "outline", handoff_requested: "default", human_active: "secondary" } as const;

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short" });
}

export default async function ConversationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const filter = params.view === "all" ? "all" : "needs_human";
  const [conversations, problems] = await Promise.all([listConversations(filter), getRecentProblems()]);
  const problemParts = [
    problems.failedDeliveries ? `${problems.failedDeliveries} reply(s) failed to send` : null,
    problems.aiErrors ? `${problems.aiErrors} AI error(s), answered with keyword rules` : null,
    problems.throttled ? `${problems.throttled} message(s) skipped for flooding` : null,
  ].filter(Boolean);

  return (
    <PageBody>
      <AutoRefresh />
      <PageHeader title="Conversations" description="Updates every 15 seconds" />
      {params.deleted === "1" ? (
        <Alert role="status">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>Customer data deleted.</AlertTitle>
        </Alert>
      ) : null}
      {problemParts.length ? (
        <Alert variant="destructive" role="status">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>Last 24 hours: {problemParts.join(" · ")}. Check the WhatsApp page and your Gemini key.</AlertDescription>
        </Alert>
      ) : null}
      <NavTabs aria-label="Filter conversations">
        <NavTab href="/admin/conversations" active={filter === "needs_human"}>Needs a human</NavTab>
        <NavTab href="/admin/conversations?view=all" active={filter === "all"}>All</NavTab>
      </NavTabs>

      {conversations.length === 0 ? (
        <Empty className="border">
          {filter === "needs_human" ? (
            <EmptyHeader>
              <EmptyDescription>
                No one is waiting for a person right now. <NavLink href="/admin/conversations?view=all">See all conversations</NavLink>
              </EmptyDescription>
            </EmptyHeader>
          ) : (
            <EmptyHeader>
              <EmptyTitle>No customer has messaged the bot yet.</EmptyTitle>
              <EmptyDescription>
                Chats appear here as soon as someone sends a WhatsApp message to the bot&apos;s number. To test, send &quot;hi&quot; to it
                from another phone. Messages sent from the bot&apos;s own phone are ignored.
              </EmptyDescription>
            </EmptyHeader>
          )}
        </Empty>
      ) : (
        <Card className="gap-0 py-0">
          <ItemGroup className="gap-0 divide-y">
            {conversations.map((conversation) => (
              <div role="listitem" key={conversation.id}>
                <Item render={<NavLink href={`/admin/conversations/${conversation.id}`} />} className="rounded-none px-4 py-3">
                  <ItemContent className="min-w-0 basis-56">
                    <ItemTitle>{conversation.contactLabel}</ItemTitle>
                    <ItemDescription className="line-clamp-1">{conversation.preview ?? "No messages"}</ItemDescription>
                    {conversation.openHandoff ? (
                      <span className="flex items-center gap-1.5 text-xs font-medium">
                        {conversation.openHandoff.alertFailed ? <AlertTriangle className="size-3.5 text-destructive" aria-label="Support alert failed" /> : null}
                        Asked for a person {timeAgo(conversation.openHandoff.requestedAt)}
                      </span>
                    ) : null}
                  </ItemContent>
                  <ItemActions className="flex-wrap text-xs text-muted-foreground">
                    <span>{timeAgo(conversation.lastMessageAt)}</span>
                    {conversation.leadStatus ? <span>Lead: {conversation.leadStatus}</span> : null}
                    <Badge variant={stateVariants[conversation.state]}>{stateLabels[conversation.state]}</Badge>
                  </ItemActions>
                </Item>
              </div>
            ))}
          </ItemGroup>
        </Card>
      )}
    </PageBody>
  );
}
