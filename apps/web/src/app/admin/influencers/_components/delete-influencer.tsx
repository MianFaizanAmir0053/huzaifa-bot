"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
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

export function DeleteInfluencer({ name, orders, action }: { name: string; orders: number; action: () => Promise<ActionState> }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col items-start gap-2">
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger render={<Button type="button" variant="destructive" disabled={pending} />}>
          {pending ? <Spinner aria-hidden data-icon="inline-start" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}
          {pending ? "Deleting…" : "Delete influencer"}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Their visit counts are deleted for good and their links stop crediting anyone.
              {orders > 0 ? ` Their ${orders === 1 ? "order stays" : `${orders} orders stay`}, but won't show who sent ${orders === 1 ? "it" : "them"} any more.` : ""} To stop for a while, pause them instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setOpen(false);
                // On success the action moves on to the list.
                startTransition(async () => setState(await action()));
              }}
            >
              Delete influencer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <FormStatus state={state} />
    </div>
  );
}
