// A note that several people can write in, each on their own phone.

// A browser sends each line break as two characters.
export const plainNote = (text: unknown): string => (typeof text === "string" ? text : "").replace(/\r\n?/g, "\n").trim();

// The note that a form sends (conversations/note-form.tsx), or null when the one it was written on top of has been
// changed since: then nobody has seen what it would replace.
export const noteToSave = (formData: FormData, stored: string | null): string | null =>
  plainNote(formData.get("was")) === plainNote(stored) ? plainNote(formData.get("note")) : null;

export const NOTE_CHANGED = "Yours isn't saved yet: somebody changed the note meanwhile. Look at it above, then save again.";
