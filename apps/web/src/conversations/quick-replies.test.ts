import { expect, it } from "vitest";
import { quickReplies } from "./quick-replies";

it("speaks the customer's language, and English when it isn't known", () => {
  expect(quickReplies("roman_ur")[0]).toContain("Assalam o alaikum");
  expect(quickReplies("ur")[0]).toContain("السلام");
  expect(quickReplies(null)).toBe(quickReplies("en"));
  expect(quickReplies("fr")).toBe(quickReplies("en"));
  expect(new Set(["en", "ur", "roman_ur"].map((language) => quickReplies(language).length)).size).toBe(1);
});
