import { describe, expect, it } from "vitest";
import { canUse, newPasswordProblem, parseRole, temporaryPassword } from "./roles";

describe("canUse", () => {
  it("lets the owner use everything", () => {
    expect(canUse("owner")).toBe(true);
    expect(canUse("owner", "orders")).toBe(true);
  });

  it("lets staff use only photos and orders", () => {
    expect(canUse("staff")).toBe(false);
    expect(canUse("staff", "orders")).toBe(true);
    expect(canUse("staff", "photos")).toBe(true);
  });
});

describe("parseRole", () => {
  it("knows only owner and staff", () => {
    expect(parseRole("owner")).toBe("owner");
    expect(parseRole("staff")).toBe("staff");
    expect(parseRole("admin")).toBeNull();
    expect(parseRole(null)).toBeNull();
  });
});

describe("temporaryPassword", () => {
  it("makes three groups of four easy-to-read characters, a capital first and a digit last", () => {
    for (let run = 0; run < 50; run++) expect(temporaryPassword()).toMatch(/^[A-HJKMNP-Z][a-hjkmnp-z2-9]{3}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{3}[2-9]$/);
  });

  it("differs every time", () => {
    const seen = new Set(Array.from({ length: 200 }, () => temporaryPassword()));
    expect(seen.size).toBe(200);
  });

  it("skips bytes that would favour some characters", () => {
    // For the capital, 253 and above are skipped and 0 is "A"; then 30 is "9", 1 is "b", and the last digit from 1 is "3".
    const bytes = [255, 254, 253, 0, 30, ...Array.from({ length: 10 }, () => 1)];
    expect(temporaryPassword(() => Uint8Array.from(bytes))).toBe("A9bb-bbbb-bbb3");
  });
});

describe("newPasswordProblem", () => {
  const email = "staff@shop.test";

  it("accepts a long enough password typed twice", () => {
    expect(newPasswordProblem("tailor-lahore-42", "tailor-lahore-42", email)).toBeNull();
  });

  it("says what's wrong", () => {
    expect(newPasswordProblem("short", "short", email)).toMatch(/at least 10/);
    expect(newPasswordProblem("x".repeat(73), "x".repeat(73), email)).toMatch(/at most 72/);
    expect(newPasswordProblem(" tailor-lahore-42", " tailor-lahore-42", email)).toMatch(/space/);
    expect(newPasswordProblem("STAFF@shop.test", "STAFF@shop.test", email)).toMatch(/email/);
    expect(newPasswordProblem("tailor-lahore-42", "tailor-lahore-43", email)).toMatch(/don't match/);
  });

  it("counts bytes, not characters, against the limit", () => {
    // Each Urdu letter is two bytes.
    expect(newPasswordProblem("ب".repeat(37), "ب".repeat(37), email)).toMatch(/at most 72/);
    expect(newPasswordProblem("ب".repeat(36), "ب".repeat(36), email)).toBeNull();
  });
});
