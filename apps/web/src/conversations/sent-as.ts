import type { InboundMessage } from "@huzaifa/contracts";

// How a customer's message came when it wasn't typed: said in a voice note, or as a video (its picture then shows moments
// of it), or one of these that nobody could open or make out. The messages table only knows text and image, so it is kept
// as a mark in front of the stored words: "🎤 bhai hoodie hai?". Only the repository and the admin's queries see the mark.
// A document, such as the PDF of a payment, is never opened here.
export type SentAs = "voice" | "video" | "photo" | "document";

const MARKS: Record<SentAs, string> = { voice: "🎤", video: "🎬", photo: "📷", document: "📄" };

export function sentAsOf(message: Pick<InboundMessage, "spoken" | "fromVideo" | "unopened">): SentAs | undefined {
  return message.fromVideo ? "video" : message.spoken ? "voice" : message.unopened;
}

export function withMark(text: string | undefined, sentAs: SentAs | undefined): string | null {
  return [sentAs && MARKS[sentAs], text?.trim()].filter(Boolean).join(" ") || null;
}

export function readMark(stored: string | null): { text: string | null; sentAs?: SentAs } {
  for (const [sentAs, mark] of Object.entries(MARKS) as [SentAs, string][]) {
    if (stored === mark) return { text: null, sentAs };
    if (stored?.startsWith(`${mark} `)) return { text: stored.slice(mark.length + 1), sentAs };
  }
  return { text: stored };
}

const NAMES: Record<SentAs, string> = { voice: "Voice note", video: "Video", photo: "Photo", document: "File" };

// The last message in the admin's list of chats: "🎤 bhai hoodie hai?", "📷 Photo".
export function previewOf(message: { content_type: "text" | "image"; text_content: string | null }): string | null {
  const { text, sentAs } = readMark(message.text_content);
  // A photo sent along with a voice note is still a photo.
  const as = message.content_type === "image" && sentAs !== "video" ? "photo" : sentAs;
  return as ? `${MARKS[as]} ${text ?? NAMES[as]}` : text;
}

// In a chat in the admin: what the words and the picture of a message are (`label`), and what the bot couldn't open or
// make out (`unopened`).
export function describeSentAs(message: { type: "text" | "image"; text: string | null; sentAs?: SentAs }): { label?: string; unopened?: string } {
  const { type, text, sentAs } = message;
  if (!sentAs) return {};
  if (sentAs === "voice") return text ? { label: "voice note, written down by the bot" } : { unopened: "Voice note the bot couldn't make out. Listen to it on the bot's phone." };
  if (type === "image") return sentAs === "video" ? { label: "video, a few moments of it" } : {};
  if (sentAs === "document") return { unopened: "File, such as a PDF: the bot can't open it. Look at it on the bot's phone." };
  return { unopened: `${NAMES[sentAs]} that didn't open here. Look at it on the bot's phone.` };
}
