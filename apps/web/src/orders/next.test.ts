import { describe, expect, it } from "vitest";
import { moneyOf, nextFor, previewsOf, TYPED } from "./next";
import { doubtLine, failedLine, proofLine, receivedLine, repeatedLine, saysPaidLine, settledLine, WANTS_CASH, wishLine, withTeamNote } from "./notes";
import { HELD, ON_DELIVERY } from "./order";
import type { Proof } from "./proof";
import { adminOrder, at } from "./test-order";

const NOW = new Date(at("16:00"));
const PROOF: Proof = { isProof: true, amountPkr: 2_750, reference: "TX123", paidTo: "", paidAt: "", paidOn: null, state: "completed" };
const proof = (amountPkr: number | null = 2_750) => proofLine({ ...PROOF, amountPkr }, "screenshot", "", NOW);
const note = (...lines: string[]) => lines.join("\n");
const NO_ADDRESS = { name: "Ayesha", phone: "920000000001", address: null, city: null, note: null };

describe("nextFor", () => {
  it("asks for a look at the account once a payment is there", () => {
    const next = nextFor(adminOrder({ internalNote: proof() }));
    expect(next).toEqual({ title: "Check your account for Rs 2,750", about: ["They have sent a payment proof for it: Rs 2,750, completed, ref TX123."], warning: null, step: "accept", button: "", wish: null });
    expect(nextFor(adminOrder({ internalNote: saysPaidLine("kar di") })).about).toEqual(["They say they have paid for it.", "They haven't sent a screenshot of it."]);
  });

  it("follows an order that is paid at the door", () => {
    const agreed = { cod: true, fingerprint: `${ON_DELIVERY}abc` };
    const draft = nextFor(adminOrder({ ...agreed, status: "draft", placedAt: null }));
    expect(draft.title).toBe("Waiting for them to confirm it");
    expect(nextFor(adminOrder({ ...agreed, internalNote: WANTS_CASH })).about).toContain("They have confirmed the order in the chat.");
    // Asked, and never answered: they sent something else.
    expect(nextFor(adminOrder(agreed)).about).not.toContain("They have confirmed the order in the chat.");
    const delivered = { cod: true, status: "delivered" as const, deliveredAt: at("17:00") };
    expect(nextFor(adminOrder(delivered))).toMatchObject({ step: "collect", button: "I have the cash", about: ["The courier collected Rs 2,750. Press the button once you have that money from them."] });
    expect(nextFor(adminOrder({ ...delivered, internalNote: receivedLine(2_750, NOW) }))).toMatchObject({ step: null });
    expect(nextFor(adminOrder({ ...delivered, cod: false }))).toMatchObject({ step: null });
  });

  it("warns of parcels that came back, while the order can still be stopped", () => {
    const warning = (more: Parameters<typeof adminOrder>[0], ...numbers: number[]) => nextFor(adminOrder({ cod: true, ...more }), numbers).warning;
    expect(warning({}, 990)).toBe("Order #990 with cash on delivery came back from this customer before. Better call them before you send this one.");
    expect(warning({ status: "confirmed" }, 990, 995)).toContain("Orders #990 and #995 with");
    expect(warning({})).toBeNull();
    expect(warning({ status: "shipped" }, 990)).toBeNull();
    expect(warning({ cod: false }, 990)).toBeNull();
    expect(nextFor(adminOrder({ cod: true, status: "cancelled", shippedAt: at("17:00"), cancelledAt: at("18:00") })).title).toMatch(/^The parcel came back, /);
  });

  it("says when the screenshot isn't about the total", () => {
    const warning = (...amounts: (number | null)[]) => nextFor(adminOrder({ internalNote: note(...amounts.map(proof)) })).warning;
    expect(warning(2_000)).toBe("Their screenshot says Rs 2,000, but the order costs Rs 2,750.");
    expect(warning(2_000, 500)).toBe("Their screenshots say Rs 2,000 and Rs 500, but the order costs Rs 2,750.");
    // Paid in two parts, sent once more, or not readable.
    for (const amounts of [[2_000, 750], [2_750, 2_750], [null]]) expect(warning(...amounts)).toBeNull();
    // No delivery charge is set: whatever they agreed on for it is more than the pieces cost.
    expect(nextFor(adminOrder({ internalNote: proof(2_750), deliveryFeePkr: null })).warning).toBeNull();
    expect(nextFor(adminOrder({ internalNote: proof(2_000), deliveryFeePkr: null })).warning).not.toBeNull();
    // Once the team has taken the payment it was fine, and who pays the courier may send any part before.
    expect(nextFor(adminOrder({ status: "confirmed", internalNote: proof(2_000) })).warning).toBeNull();
    expect(nextFor(adminOrder({ cod: true, internalNote: proof(500) })).warning).toBeNull();
    expect(nextFor(adminOrder({ status: "cancelled", internalNote: note(proof(2_000), receivedLine(2_000, NOW)) })).warning).toBeNull();
  });

  it("shows what speaks against a screenshot, until the team has looked at its account", () => {
    const doubt = doubtLine(repeatedLine("TX123", [1007]), NOW);
    const said = "Its transaction ID TX123 stands on the payment for order #1007 already.";
    expect(nextFor(adminOrder({ internalNote: note(proof(), doubt, doubt) })).warning).toBe(said);
    expect(nextFor(adminOrder({ internalNote: note(proof(2_000), doubt) })).warning).toBe(`Their screenshot says Rs 2,000, but the order costs Rs 2,750. ${said}`);
    expect(nextFor(adminOrder({ status: "confirmed", internalNote: note(proof(), doubt, receivedLine(2_750, NOW)) })).warning).toBeNull();
    // The team's own words never take it away.
    expect(withTeamNote({ internalNote: note(proof(), doubt) }, "Asked them")).toContain(said);
  });

  it("looks for whatever somebody has sent who wanted to pay the courier", () => {
    const cash = (status: "placed" | "confirmed" | "packed", ...lines: string[]) => nextFor(adminOrder({ cod: true, status, internalNote: note(...lines) }));
    for (const status of ["placed", "confirmed", "packed"] as const) {
      expect(cash(status, proof(500))).toMatchObject({ title: "Check your account for Rs 500", about: ["They have sent a payment proof for it: Rs 500, completed, ref TX123.", "They had asked for cash on delivery."], step: "accept" });
      // Without a screenshot they can still have paid all of it.
      expect(cash(status, saysPaidLine("kar di hai"))).toMatchObject({ title: "Check your account for Rs 2,750", about: ["They say they have paid for it.", "They haven't sent a screenshot of it.", "They had asked for cash on delivery."], step: "accept" });
    }
    const looked = [proof(500), receivedLine(500, NOW)];
    expect(cash("confirmed", ...looked)).toMatchObject({ title: "Pack it and give it to the courier", about: ["Rs 500 has arrived.", "The courier collects Rs 2,250."], step: "dispatch" });
    // Then they send the rest after all.
    expect(cash("confirmed", ...looked, proof(2_250))).toMatchObject({ title: "Check your account for Rs 2,250", about: ["They have sent a payment proof for it: Rs 2,250, completed, ref TX123.", "Rs 500 had arrived before."], step: "accept" });
    expect(cash("confirmed", ...looked, saysPaidLine("baqi bhi kar di")).title).toBe("Check your account for Rs 2,250");
    const out = nextFor(adminOrder({ cod: true, status: "shipped", internalNote: note(...looked, proof(2_250)) }));
    expect(out).toMatchObject({ step: "deliver", title: "On the way" });
    expect(out.about).toEqual(["Rs 500 has arrived.", "The courier collects Rs 2,250.", "They have sent a payment proof for it: Rs 2,250, completed, ref TX123.", "If it has arrived, write it down below and tell the courier: they must not collect it again."]);
  });

  it("knows how far an open order is", () => {
    const open = (more: Parameters<typeof adminOrder>[0]) => nextFor(adminOrder({ status: "draft", placedAt: null, ...more }));
    expect(open({ details: NO_ADDRESS, fingerprint: null })).toMatchObject({ title: "They are still ordering", about: ["The bot is asking for their address and city."], step: null });
    expect(open({})).toMatchObject({ title: "Waiting for their payment", about: ["They have your account numbers and the total: Rs 2,750."], step: "accept" });
    expect(open({ fingerprint: null }).about).toEqual(["They haven't got the total yet."]);
    expect(open({ fingerprint: `${HELD}abc` })).toMatchObject({ title: "Look for the size on the shelf", step: "bill", button: "I have it, send the account numbers" });
    expect(open({ internalNote: saysPaidLine("kar di") })).toMatchObject({ title: "Check your account for Rs 2,750", step: "accept" });
    expect(open({ internalNote: failedLine({ ...PROOF, state: "failed" }, NOW) })).toMatchObject({ title: "Waiting for their payment" });
    const paid = open({ internalNote: proof(), details: NO_ADDRESS });
    expect(paid).toMatchObject({ title: "Check your account for Rs 2,750", step: null });
    expect(paid.about.at(-1)).toBe("Still missing: their address and city. The bot has asked for it. You can also write it under Send to.");
    expect(open({ internalNote: proof() })).toMatchObject({ title: "Check your account for Rs 2,750", step: "accept" });
  });

  it("goes on to the courier and the door", () => {
    expect(nextFor(adminOrder({ cod: true }))).toMatchObject({ title: "They want to pay the courier Rs 2,750", step: "accept" });
    for (const status of ["confirmed", "packed"] as const) expect(nextFor(adminOrder({ status }))).toMatchObject({ title: "Pack it and give it to the courier", about: ["It's paid."], step: "dispatch", button: "Dispatched" });
    expect(nextFor(adminOrder({ status: "confirmed", cod: true })).about).toEqual(["The courier collects Rs 2,750."]);
    expect(nextFor(adminOrder({ status: "shipped", shippedAt: at("17:00") }))).toMatchObject({ title: "On the way", step: "deliver" });
    expect(nextFor(adminOrder({ status: "delivered", deliveredAt: at("17:00"), tracking: "TCS 123" }))).toMatchObject({ about: ["Sent with TCS 123."], step: null });
    const cancelled = nextFor(adminOrder({ status: "cancelled", cancelledAt: at("17:00"), cancelReason: "None left", internalNote: proof() }));
    expect(cancelled).toMatchObject({ step: "reopen", about: ["None left", "They have sent a payment proof for it: Rs 2,750, completed, ref TX123."] });
    // Taken up again, with money from before.
    const again = nextFor(adminOrder({ internalNote: note(proof(), receivedLine(2_750, NOW), settledLine("Taken up again", NOW)) }));
    expect(again).toMatchObject({ title: "Check your account for Rs 2,750", step: "accept", about: ["They have sent a payment proof for it: Rs 2,750, completed, ref TX123.", "Rs 2,750 had arrived before."] });
  });

  it("puts what they asked for since first, while the parcel is still here", () => {
    const wants = note(proof(), wishLine("cancel", "cancel kar dein"));
    expect(nextFor(adminOrder({ status: "confirmed", internalNote: wants }))).toMatchObject({ wish: { title: "They want to cancel it", words: "cancel kar dein", help: null }, title: "Pack it and give it to the courier", step: "dispatch" });
    expect(nextFor(adminOrder({ status: "confirmed", internalNote: wishLine("change", "XL kar dein") })).wish).toEqual({ title: "They want to change it", words: "XL kar dein", help: "You can change a size under Pieces, and where the parcel goes under Send to." });
    expect(nextFor(adminOrder({ status: "confirmed", internalNote: note(wants, wishLine("keep", "nahi bhej dein")) })).wish).toBeNull();
    expect(nextFor(adminOrder({ status: "confirmed", internalNote: note(wants, settledLine("Answered what they asked for", NOW)) })).wish).toBeNull();
    for (const status of ["shipped", "delivered", "cancelled"] as const) expect(nextFor(adminOrder({ status, internalNote: wants })).wish).toBeNull();
  });
});

describe("moneyOf", () => {
  const expected = (more: Parameters<typeof adminOrder>[0]) => moneyOf(adminOrder(more)).expected;

  it("expects what they have sent, or say they have", () => {
    expect(expected({})).toBe(2_750);
    expect(expected({ cod: true })).toBe(0);
    for (const cod of [true, false]) {
      expect(expected({ cod, internalNote: proof(500) })).toBe(500);
      expect(expected({ cod, internalNote: note(proof(2_000), proof(750)) })).toBe(2_750);
      expect(expected({ cod, internalNote: note(proof(2_750), proof(2_750)) })).toBe(2_750);
      expect(expected({ cod, internalNote: saysPaidLine("kar di") })).toBe(2_750);
      expect(expected({ cod, internalNote: proof(null) })).toBe(2_750);
    }
  });

  it("goes on from what the team has written down", () => {
    const looked = [proof(500), receivedLine(500, NOW)];
    expect(moneyOf(adminOrder({ cod: true, status: "confirmed", internalNote: note(...looked) }))).toEqual({ total: 2_750, plusDelivery: false, before: 500, expected: 500, confirmed: true });
    expect(expected({ cod: true, internalNote: note(...looked, proof(2_250)) })).toBe(2_750);
    expect(expected({ cod: true, internalNote: note(...looked, proof(300)) })).toBe(800);
    // The same screenshot once more.
    expect(expected({ cod: true, internalNote: note(...looked, proof(500)) })).toBe(500);
    // Nothing had come when they looked.
    expect(expected({ cod: true, internalNote: note(proof(500), receivedLine(0, NOW)) })).toBe(0);
  });
});

describe("previewsOf", () => {
  it("shows each message with a place for the team's own words", () => {
    const previews = previewsOf(adminOrder({ language: "en" }));
    expect(previews.all).toContain("We've received your payment for order #1001");
    expect(previews.none).toContain("Your order #1001 is confirmed ✅ You pay the courier Rs 2,750 when it arrives.");
    expect(previews.part).toContain(`We've received ${TYPED} for order #1001, thank you! ✅ You pay the courier the remaining ${TYPED} when it arrives.`);
    for (const language of ["en", "roman_ur", "ur"] as const) expect(previewsOf(adminOrder({ language })).part.split(TYPED)).toHaveLength(3);
    expect(previews.dispatch).toContain(`tracking ID: ${TYPED}`);
    expect(previews.cancel).toContain(`\n${TYPED}\n`);
    // A payment for a parcel that is out already.
    expect(previewsOf(adminOrder({ language: "en", status: "shipped" })).all).toBe("We've received your payment for order #1001, thank you! ✅");
    for (const text of [previews.all, previews.none, previews.deliver]) expect(text).not.toContain(TYPED);
    for (const text of [previews.dispatch, previews.cancel]) expect(text.split(TYPED)).toHaveLength(2);
  });
});
