import { describe, expect, it } from "vitest";
import { formatPhone, normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it("accepts Pakistani mobiles in every usual shape and international numbers with a prefix", () => {
    for (const raw of ["0300 1234567", "03001234567", "+92 300 1234567", "0092-300-1234567", "923001234567", "3001234567", "(0300) 123-4567"]) {
      expect(normalizePhone(raw), raw).toBe("923001234567");
    }
    expect(normalizePhone("+971 50 123 4567")).toBe("971501234567");
    for (const raw of ["042 1234567", "12345", "0300 12345", "call me", "971501234567"]) expect(normalizePhone(raw), raw).toBeNull();
  });
});

describe("formatPhone", () => {
  it("writes Pakistani mobiles the local way and other numbers with a plus", () => {
    expect(formatPhone("923001234567")).toBe("0300 1234567");
    expect(formatPhone("971501234567")).toBe("+971501234567");
  });
});
