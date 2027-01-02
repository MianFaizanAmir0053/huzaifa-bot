"use client";

import { useRef, useState, type ComponentProps, type RefObject } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export type Question = { title: string; text: string; yes: string; danger?: boolean };

// A button that asks once before it does something, when there is something to lose (`question`). `next`: where the
// keyboard goes on after a yes.
export function ConfirmButton({ question, next, onConfirm, ...button }: Omit<ComponentProps<typeof Button>, "onClick"> & { question?: Question; next: RefObject<HTMLElement | null>; onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  // Kept while the dialog closes: after a yes there may be nothing to ask any more.
  const [asked, setAsked] = useState<Question>();
  const agreed = useRef(false);
  return (
    <>
      <Button
        type="button"
        aria-haspopup={question ? "dialog" : undefined}
        onClick={() => {
          if (!question) return onConfirm();
          agreed.current = false;
          setAsked(question);
          setOpen(true);
        }}
        {...button}
      />
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent finalFocus={() => (agreed.current ? next.current : true)}>
          <AlertDialogHeader>
            <AlertDialogTitle>{asked?.title}</AlertDialogTitle>
            <AlertDialogDescription className="break-words">{asked?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              variant={asked?.danger ? "destructive" : "default"}
              onClick={() => {
                agreed.current = true;
                setOpen(false);
                onConfirm();
              }}
            >
              {asked?.yes}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
