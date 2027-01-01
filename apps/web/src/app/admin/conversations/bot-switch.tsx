"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionState } from "@/components/admin/form-status";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type SetBot = (on: boolean) => Promise<ActionState>;

// At the top: below, they would cover the reply box.
async function tellResult(result: Promise<ActionState>, done?: string) {
  const { error, message } = await result.catch((): ActionState => ({ error: "That didn't work. Try again." }));
  if (error) toast.error(error, { position: "top-center" });
  else toast.success(done ?? message, { position: "top-center" });
}

// For a customer who waits for the team while the bot still answers them: settles it without a message.
export function NoReplyNeeded({ action }: { action: SetBot }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(() => tellResult(action(true), "Done. The chat left “Needs reply”."))}>
      {pending ? "Saving…" : "No reply needed"}
    </Button>
  );
}

// Whether the bot answers in this chat. `waiting`: the customer still waits for the team, so turning the bot on asks first.
export function BotSwitch({ on, waiting, action }: { on: boolean; waiting: boolean; action: SetBot }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(on);
  const [asking, setAsking] = useState(false);
  const change = (next: boolean) =>
    start(async () => {
      setShown(next);
      await tellResult(action(next));
    });
  return (
    <>
      <label className="flex h-10 cursor-pointer items-center gap-2.5 text-sm font-medium whitespace-nowrap">
        {shown ? "Bot on" : "Bot off"}
        <Switch checked={shown} disabled={pending} onCheckedChange={(next) => (next && waiting ? setAsking(true) : change(next))} aria-label="Bot answers in this chat" />
      </label>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn the bot on without a reply?</AlertDialogTitle>
            <AlertDialogDescription>This customer is still waiting for you. With the bot on, the chat leaves “Needs reply”.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAsking(false);
                change(true);
              }}
            >
              Turn bot on
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
