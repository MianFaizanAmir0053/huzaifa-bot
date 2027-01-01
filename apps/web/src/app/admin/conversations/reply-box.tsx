"use client";

import { MessageSquareText, SendHorizontal } from "lucide-react";
import { useRef, useState, useTransition, type KeyboardEvent } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_REPLY, type Replied } from "@/conversations/reply";

// What was typed and not sent yet, by chat: looking into another chat must not lose it.
const unsent = new Map<string, string>();

export function ReplyBox({ chatId, name, botOn, ready, action }: { chatId: string; name: string; botOn: boolean; ready: string[]; action: (text: string) => Promise<Replied> }) {
  const [text, setText] = useState(() => unsent.get(chatId) ?? "");
  const [result, setResult] = useState<ActionState>({});
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);

  const type = (next: string) => {
    setText(next);
    unsent.set(chatId, next);
  };
  const send = () => {
    if (pending || !text.trim()) return;
    setResult({});
    start(async () => {
      // Without an answer nobody knows whether it went out, so the words stay but aren't sent again by themselves.
      const replied = await action(text.trim()).catch((): Replied => ({ sent: false, error: "No answer from the website. Look whether your message is in the chat before you send it again." }));
      if (replied.sent) type("");
      setResult({ error: replied.sent ? replied.warning : replied.error });
      box.current?.focus();
    });
  };
  // On a phone's keyboard Enter makes a new line, as in WhatsApp there.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
    event.preventDefault();
    send();
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex shrink-0 flex-col gap-2 border-t px-4 py-3 md:px-6"
    >
      <FormStatus state={result} />
      <div className="flex items-end gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="secondary" size="icon-lg" aria-label="Ready replies" title="Ready replies" disabled={pending} />}>
            <MessageSquareText className="size-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" className="w-80 max-w-[calc(100vw-2rem)]">
            {ready.map((reply) => (
              <DropdownMenuItem
                key={reply}
                dir="auto"
                className="cursor-pointer px-3 py-2.5 whitespace-normal"
                onClick={() => {
                  type(text.trim() ? `${text.trimEnd()} ${reply}` : reply);
                  requestAnimationFrame(() => box.current?.focus());
                }}
              >
                {reply}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Textarea
          ref={box}
          dir="auto"
          rows={1}
          value={text}
          maxLength={MAX_REPLY}
          readOnly={pending}
          onChange={(event) => type(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Write a reply"
          aria-label={`Reply to ${name}`}
          className="max-h-40 min-h-12 flex-1 resize-none py-3"
        />
        <Button type="submit" size="lg" disabled={pending || !text.trim()} className="max-sm:w-12 max-sm:px-0">
          {pending ? <Spinner className="size-5" /> : <SendHorizontal className="size-5" />}
          <span className="max-sm:sr-only">{pending ? "Sending…" : "Send"}</span>
        </Button>
      </div>
      {botOn && text.trim() ? <p className="text-xs text-muted-foreground">Sending this turns the bot off in this chat, so you two don&apos;t talk over each other.</p> : null}
    </form>
  );
}
