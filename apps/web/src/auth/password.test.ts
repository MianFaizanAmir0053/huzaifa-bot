import { describe, expect, it } from "vitest";
import { newPasswordProblem } from "./password";

describe("newPasswordProblem", () => {
  const email = "owner@shop.test";

  it("accepts a long enough password typed twice", () => {
    expect(newPasswordProblem("tailor-lahore-42", "tailor-lahore-42", email)).toBeNull();
  });

  it("says what's wrong", () => {
    expect(newPasswordProblem("short", "short", email)).toMatch(/at least 10/);
    expect(newPasswordProblem("x".repeat(73), "x".repeat(73), email)).toMatch(/at most 72/);
    expect(newPasswordProblem(" tailor-lahore-42", " tailor-lahore-42", email)).toMatch(/space/);
    expect(newPasswordProblem("OWNER@shop.test", "OWNER@shop.test", email)).toMatch(/email/);
    expect(newPasswordProblem("tailor-lahore-42", "tailor-lahore-43", email)).toMatch(/don't match/);
  });

  it("counts bytes, not characters, against the limit", () => {
    // Each Urdu letter is two bytes.
    expect(newPasswordProblem("ب".repeat(37), "ب".repeat(37), email)).toMatch(/at most 72/);
    expect(newPasswordProblem("ب".repeat(36), "ب".repeat(36), email)).toBeNull();
  });
});
