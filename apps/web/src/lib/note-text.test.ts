import { describe, expect, it } from "vitest";
import { noteToSave, plainNote } from "./note-text";

const sent = (was: string, note: string) => {
  const formData = new FormData();
  formData.set("was", was);
  formData.set("note", note);
  return formData;
};

describe("noteToSave", () => {
  it("takes a note that was written on top of the one that still stands", () => {
    expect(noteToSave(sent("", "Call after 6pm "), null)).toBe("Call after 6pm");
    expect(noteToSave(sent("Call after 6pm", ""), "Call after 6pm")).toBe("");
  });

  it("holds back one that would replace what nobody has seen", () => {
    expect(noteToSave(sent("", "Call after 6pm"), "Wants it in black")).toBeNull();
    expect(noteToSave(sent("Wants it in black", "Call after 6pm"), null)).toBeNull();
  });

  it("knows the same lines however their breaks are written", () => {
    expect(noteToSave(sent("one\r\ntwo", "one\r\ntwo\r\nthree"), "one\ntwo")).toBe("one\ntwo\nthree");
    expect(noteToSave(sent("one\ntwo", "one"), "one\r\ntwo\n")).toBe("one");
    expect(plainNote(null)).toBe("");
  });
});
