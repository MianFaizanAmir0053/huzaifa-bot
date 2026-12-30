import { startTransition, type SubmitEvent } from "react";

// For a form's onSubmit, next to its action. React empties a form after every try, also after one that didn't work;
// this way it keeps what was typed.
export const keepInput = (action: (formData: FormData) => void) => (event: SubmitEvent<HTMLFormElement>) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  startTransition(() => action(formData));
};
