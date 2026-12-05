"use client";

import { KeyRound } from "lucide-react";
import { useState, useTransition } from "react";
import { FormStatus } from "@/components/admin/form-status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { TeamActionState } from "../actions";
import { TemporaryPassword } from "./temporary-password";

// Asks first, then shows the new password in the same dialog until it's closed.
export function ResetPasswordButton({ email, loginUrl, action }: { email: string; loginUrl: string; action: () => Promise<TeamActionState> }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<TeamActionState>({});
  const [pending, startTransition] = useTransition();

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // Kept open while the reset runs, so the new password can't be lost.
        if (pending) return;
        setOpen(next);
        if (next) setState({});
      }}
    >
      <AlertDialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <KeyRound data-icon="inline-start" aria-hidden="true" />
        Reset password
      </AlertDialogTrigger>
      <AlertDialogContent>
        {state.password ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>New password ready</AlertDialogTitle>
              <AlertDialogDescription>Their old password has stopped working.</AlertDialogDescription>
            </AlertDialogHeader>
            <TemporaryPassword email={email} password={state.password} loginUrl={loginUrl} />
            <AlertDialogFooter>
              <AlertDialogCancel>Done</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset the password for {email}?</AlertDialogTitle>
              <AlertDialogDescription>Their current password stops working, and you get a new one to give them.</AlertDialogDescription>
            </AlertDialogHeader>
            <FormStatus state={state} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={pending} onClick={() => startTransition(async () => setState(await action()))}>
                {pending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
                {pending ? "Resetting…" : "Reset password"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
