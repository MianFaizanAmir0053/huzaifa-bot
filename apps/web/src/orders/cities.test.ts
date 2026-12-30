import { describe, expect, it } from "vitest";
import { cityIn, cityMeant, namesCity, standsIn, withoutCity } from "./cities";

describe("cityIn", () => {
  it("takes the last city named, also in short or in Urdu", () => {
    expect(cityIn("House 5, Lahore, Sheikhupura")).toBe("Sheikhupura");
    expect(cityIn("gulshan block 5 khi")).toBe("Karachi");
    expect(cityIn("ماڈل ٹاؤن لاہور")).toBe("Lahore");
    expect(cityIn("mirpur khas")).toBe("Mirpur Khas");
    expect(cityIn("Model Town")).toBeUndefined();
  });

  it.each(["House 12, Samanabad, Multan Road", "Lahore Hotel ke samne", "Quetta Cafe", "Karachi Company, G-9", "ملتان روڈ", "Pindi Bhattian", "Faisalabad bypass"])("isn't misled by what is named after one: %s", (text) =>
    expect(cityIn(text)).toBeUndefined());

  it.each([["Multan Road, Lahore", "Lahore"], ["Lahore Cantt, Sarwar Road", "Lahore"], ["Gate 2, Lahore", "Lahore"], ["Rawalpindi, 6th Road", "Rawalpindi"]])("%s", (text, city) => expect(cityIn(text)).toBe(city));
});

describe("cityMeant", () => {
  it("is the one they keep", () => {
    expect(cityMeant("Karachi nahi, Lahore")).toBe("Lahore");
    expect(cityMeant("Lahore, Karachi nahi")).toBe("Lahore");
  });
});

describe("a city in an address", () => {
  it("is found however it is written, and only where it is one", () => {
    expect([standsIn("House 5, Gulberg, lhr", "Lahore"), standsIn("House 5, Multan Road", "Multan"), standsIn("House 5, Kot Radha Kishan", "Kot Radha Kishan")]).toEqual([true, false, true]);
    expect([namesCity("House 5, Multan Road", "Multan"), namesCity("House 5, Multan", "Multan"), namesCity("House 5", "Kot Radha Kishan")]).toEqual([false, true, true]);
    expect(withoutCity("House 5, Gulberg, Lahore", "Lahore")).toBe("House 5, Gulberg");
  });
});
