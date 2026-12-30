import { describe, expect, it } from "vitest";
import { describeSentAs, previewOf, readMark, sentAsOf, withMark } from "./sent-as";

describe("how a customer's message came", () => {
  it("is kept with the words, and read back without touching them", () => {
    for (const [message, text] of [
      [{ spoken: true }, "bhai hoodie hai?"],
      [{ fromVideo: true }, "ye wali"],
      [{ fromVideo: true }, undefined],
      [{ unopened: "voice" as const }, undefined],
      [{ unopened: "photo" as const }, "ye wali hai?"],
      [{ unopened: "document" as const }, "payment kar di"],
    ] as const) {
      const sentAs = sentAsOf(message);
      expect(readMark(withMark(text, sentAs))).toEqual({ text: text ?? null, sentAs });
    }
    // A typed message stays as it is.
    expect(withMark("hoodie hai?", sentAsOf({}))).toBe("hoodie hai?");
    expect(withMark(undefined, undefined)).toBeNull();
    expect(readMark("hoodie hai?")).toEqual({ text: "hoodie hai?" });
    expect(readMark(null)).toEqual({ text: null });
  });

  it("shows in the admin's list of chats", () => {
    const list = (content_type: "text" | "image", text_content: string | null) => previewOf({ content_type, text_content });
    expect(list("text", "salam")).toBe("salam");
    expect(list("text", "🎤 bhai hoodie hai?")).toBe("🎤 bhai hoodie hai?");
    expect(list("text", "🎤")).toBe("🎤 Voice note");
    expect(list("image", null)).toBe("📷 Photo");
    expect(list("image", "ye wali")).toBe("📷 ye wali");
    expect(list("image", "🎤 ye wali")).toBe("📷 ye wali");
    expect(list("image", "🎬")).toBe("🎬 Video");
    expect(list("text", "📷")).toBe("📷 Photo");
    expect(list("text", "📄")).toBe("📄 File");
  });

  it("tells the shop in the chat what was heard, what was seen, and what only the phone has", () => {
    expect(describeSentAs({ type: "text", text: "hoodie hai?" })).toEqual({});
    expect(describeSentAs({ type: "text", text: "hoodie hai?", sentAs: "voice" })).toEqual({ label: "voice note, written down by the bot" });
    expect(describeSentAs({ type: "image", text: null, sentAs: "video" })).toEqual({ label: "video, a few moments of it" });
    expect(describeSentAs({ type: "text", text: null, sentAs: "voice" }).unopened).toContain("Listen to it on the bot's phone");
    expect(describeSentAs({ type: "text", text: null, sentAs: "video" }).unopened).toContain("Video that didn't open here");
    expect(describeSentAs({ type: "text", text: "ye wali hai?", sentAs: "photo" }).unopened).toContain("Photo that didn't open here");
    expect(describeSentAs({ type: "text", text: null, sentAs: "document" }).unopened).toContain("such as a PDF");
  });
});
