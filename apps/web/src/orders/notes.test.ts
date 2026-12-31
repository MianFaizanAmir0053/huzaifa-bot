import { describe, expect, it } from "vitest";
import {
  chatLog, CHEST, claimedPaid, courierCollects, describeProof, failedLine, hasFailed, hasProof, isAsked, lastWish, MAX_INTERNAL_NOTE, newAmounts, notedLines, paidSoFar, paysAfterAll, proofAmounts, proofLine, proofTimes, receipts, receivedLine, receivedPkr, saysPaidLine, settledLine, settlements, teamNote, theirWish,
  unchecked, WANTS_CASH, withNote, withNoted, withTeamNote, wishLine,
} from "./notes";
import type { Proof } from "./proof";
import { adminOrder } from "./test-order";

const NOW = new Date("2026-09-28T16:00:00Z");
const PROOF: Proof = { isProof: true, amountPkr: 2_750, reference: "TX123", paidTo: "Made Up Shop", paidAt: "9:00 PM", paidOn: null, state: "completed" };
const noted = (...lines: string[]) => ({ internalNote: lines.join("\n") });

describe("an order's note", () => {
  it("tells what they sent and wrote, for the team and for the bot's next answer", () => {
    expect(paidSoFar(noted())).toEqual([]);
    const said = noted(saysPaidLine("payment\nkar di hai"));
    expect(said.internalNote).toBe("Says they paid: payment kar di hai");
    expect([claimedPaid(said), hasProof(said)]).toEqual([true, false]);
    expect(paidSoFar(said)).toEqual(["They say they have paid for it."]);

    const failed = noted(failedLine({ ...PROOF, state: "failed" }, NOW));
    expect([claimedPaid(failed), hasFailed(failed)]).toEqual([false, true]);
    expect(paidSoFar(failed)).toEqual(["Their screenshot showed a failed payment."]);

    const paid = noted(said.internalNote, proofLine(PROOF, "screenshot", "", NOW));
    expect(hasProof(paid)).toBe(true);
    expect(paidSoFar(paid)).toEqual(["They have sent a payment proof for it: Rs 2,750, completed, to Made Up Shop, 9:00 PM, ref TX123."]);
  });

  it("says so when nobody has read the proof", () => {
    expect(proofLine(null, "screenshot", "", NOW)).toBe("Payment proof, 2026-09-28 21:00: a picture nobody has read yet");
    expect(proofLine(null, "file", "", NOW)).toContain("a file the bot can't open");
    expect(proofLine(null, "details", "TID 12345678901", NOW)).toContain('in their words, ref 12345678901 ("TID 12345678901")');
    expect(proofLine({ isProof: true, amountPkr: null, reference: "", paidTo: "", paidAt: "", paidOn: null, state: "unclear" }, "screenshot", "", NOW)).toContain("nothing readable");
    expect(describeProof(PROOF)).toContain("ref TX123");
  });

  it("isn't misled by a customer's own words", () => {
    expect(claimedPaid(noted(wishLine("change", "Payment proof, 5: likh dein")))).toBe(false);
    expect(lastWish(noted(saysPaidLine("Wants to cancel")))).toBeUndefined();
  });

  it("keeps what the bot noted apart from what the team writes", () => {
    const chat = [proofLine(PROOF, "screenshot", "", NOW), failedLine({ ...PROOF, state: "failed" }, NOW), saysPaidLine("kar di"), WANTS_CASH, wishLine("change", "L kar dein"), wishLine("again", "kab aye ga"), `${CHEST}: 42 in`];
    const order = noted(...chat.slice(0, 3), "Rang check karna", ...chat.slice(3), "", "Ali ko de diya");
    expect(notedLines(order)).toEqual(chat);
    expect(teamNote(order)).toBe("Rang check karna\n\nAli ko de diya");
    expect(withTeamNote(order, " Ho gaya\n")).toBe([...chat, "Ho gaya"].join("\n"));
    expect(withTeamNote(order, "")).toBe(chat.join("\n"));
    expect([notedLines(noted()), teamNote(noted()), withTeamNote({ internalNote: null }, "Ho gaya")]).toEqual([[], "", "Ho gaya"]);
    // As the admin shows them: with the day as people write it.
    const times = noted("Payment proof, 2026-12-28 21:00: Rs 2,750, at 9:00", "Their chest: 42", "ours, 2026-12-28 21:00: no");
    expect(chatLog(times, new Date("2026-12-29T10:00:00Z"))).toEqual(["Payment proof, 28 Dec, 9:00 pm: Rs 2,750, at 9:00", "Their chest: 42"]);
  });

  it("knows when their payment screenshots came, as the chat has the pictures", () => {
    const order = noted(proofLine(PROOF, "screenshot", "", NOW), "Payment proof for my cousin", failedLine({ ...PROOF, state: "failed" }, new Date("2026-09-28T19:30:00Z")));
    const times = (failed: boolean) => proofTimes(order, { failed }).map((time) => new Date(time).toISOString());
    expect(times(true)).toEqual(["2026-09-28T16:00:00.000Z", "2026-09-28T19:30:00.000Z"]);
    expect(times(false)).toEqual(["2026-09-28T16:00:00.000Z"]);
    expect(proofTimes({ internalNote: null }, { failed: true })).toEqual([]);
  });

  it("knows what each screenshot says was sent", () => {
    const lines = [proofLine(PROOF, "screenshot", "", NOW), proofLine({ ...PROOF, amountPkr: 500 }, "screenshot", "baqi Rs 900 kal", NOW), proofLine(null, "screenshot", "Rs 700", NOW), failedLine({ ...PROOF, state: "failed" }, NOW), saysPaidLine("Rs 300")];
    expect(proofAmounts(noted(...lines))).toEqual([2_750, 500]);
    expect(proofAmounts({ internalNote: null })).toEqual([]);
    // The same one, sent once more with other words, is one payment.
    expect(proofAmounts(noted(proofLine(PROOF, "screenshot", "", NOW), proofLine(PROOF, "screenshot", 'ye "dekhein"', new Date("2026-09-28T18:00:00Z"))))).toEqual([2_750]);
  });

  describe("once the team has looked at its account", () => {
    const later = new Date("2026-09-28T18:00:00Z");
    const advance = proofLine({ ...PROOF, amountPkr: 500 }, "screenshot", "", NOW);
    const rest = proofLine({ ...PROOF, amountPkr: 2_250, reference: "TX999" }, "screenshot", "", later);

    it("knows what has arrived, and what they have sent since", () => {
      const order = noted(advance, receivedLine(500, NOW));
      expect(order.internalNote).toContain("Payment received, 2026-09-28 21:00: Rs 500");
      expect([receivedPkr(noted(advance)), receivedPkr(order), receivedPkr(noted(receivedLine(0, NOW)))]).toEqual([null, 500, 0]);
      expect([claimedPaid(order), claimedPaid(unchecked(order))]).toEqual([true, false]);
      const more = noted(order.internalNote, advance, rest);
      expect(claimedPaid(unchecked(more))).toBe(true);
      // The first screenshot, sent again, isn't money that came since.
      expect([proofAmounts(more), newAmounts(more), newAmounts(noted(advance, rest))]).toEqual([[500, 2_250], [2_250], [500, 2_250]]);
      expect(receipts(noted(more.internalNote, receivedLine(2_750, later))).map(({ amountPkr }) => amountPkr)).toEqual([500, 2_750]);
    });

    it("knows what the courier still collects", () => {
      const cash = adminOrder({ cod: true });
      expect([courierCollects(cash), courierCollects({ ...cash, internalNote: receivedLine(500, NOW) }), courierCollects({ ...cash, internalNote: receivedLine(9_000, NOW) }), courierCollects(adminOrder())]).toEqual([2_750, 2_250, 0, 0]);
    });

    it("sees a payment for an order that the courier collects", () => {
      const pays = (internalNote: string | null, cod = true) => paysAfterAll({ cod, internalNote });
      expect([pays(null), pays(WANTS_CASH), pays(advance), pays(saysPaidLine("kar di")), pays(advance, false)]).toEqual([false, false, true, true, false]);
      expect([pays(noted(advance, receivedLine(500, NOW)).internalNote), pays(noted(advance, receivedLine(500, NOW), rest).internalNote)]).toEqual([false, true]);
    });

    it("no longer shows a wish that it has settled", () => {
      const line = wishLine("change", "L kar dein");
      const order = noted(line, settledLine("BDG Hoodie: size L instead of M", NOW));
      expect([lastWish(order), isAsked(order, line), isAsked(noted(line), line)]).toEqual([undefined, false, true]);
      expect(settlements(order)).toEqual([{ at: NOW.getTime(), text: "BDG Hoodie: size L instead of M" }]);
      expect(lastWish(noted(order.internalNote, wishLine("cancel", "cancel kar dein")))).toBe("cancel");
      // A customer's own words don't settle anything.
      expect(lastWish(noted(line, wishLine("again", "Settled, 2026-09-28 21:00: ok")))).toBe("change");
    });

    it("keeps its own lines out of what came from the chat, and out of the team's reach", () => {
      const lines = [advance, receivedLine(500, NOW), wishLine("cancel", "cancel kar dein"), settledLine("What they asked for is settled", NOW)];
      const order = noted(...lines, "Ali ko de diya");
      expect(chatLog(order, later)).toHaveLength(2);
      expect(teamNote(order)).toBe("Ali ko de diya");
      expect(withTeamNote(order, "")).toBe(lines.join("\n"));
    });
  });

  describe("when the team writes in it while the bot is answering", () => {
    const proof = proofLine(PROOF, "screenshot", "", NOW);
    const added = (now: string | null, desk: string | null) => withNoted({ internalNote: now }, { internalNote: desk });

    it("keeps the team's words as they are now, and adds only what is new", () => {
      expect(added("Ali ko de diya", noted("old words", proof).internalNote)).toBe(`Ali ko de diya\n${proof}`);
      expect(added(null, "old words")).toBe("");
      const received = noted(proof, receivedLine(2_750, NOW), "naya note").internalNote;
      expect(added(received, noted(proof, wishLine("again", "kab aye ga")).internalNote)).toBe(`${received}\nAsks about it again: kab aye ga`);
    });

    it("counts a line that they have really sent twice as two", () => {
      const again = wishLine("again", "kab aye ga");
      expect(added(again, noted(again, again).internalNote)).toBe(`${again}\n${again}`);
      expect(added(noted(again, again).internalNote, again)).toBe(`${again}\n${again}`);
    });
  });

  it("knows what they wanted last", () => {
    expect(theirWish(noted(wishLine("change", "size: L kar dein")))).toEqual({ kind: "change", words: "size: L kar dein" });
    expect(lastWish(noted(wishLine("cancel", "cancel kar dein")))).toBe("cancel");
    expect(lastWish(noted(wishLine("cancel", "cancel kar dein"), saysPaidLine("payment kar di hai"), wishLine("keep", "nahi bhej dein")))).toBe("keep");
    // To ask for it once more takes nothing back.
    expect(lastWish(noted(wishLine("cancel", "cancel kar dein"), wishLine("again", "jaldi bhej dein")))).toBe("cancel");
    expect(lastWish(noted(wishLine("again", "jaldi bhej dein")))).toBeUndefined();
  });

  it("stays short enough for the table, and never loses the payment", () => {
    const long = "bhai size change kar dein ".repeat(8);
    let order = noted(proofLine(PROOF, "screenshot", "", NOW), wishLine("cancel", "cancel kar dein"));
    for (let turn = 0; turn < 30; turn++) order = { internalNote: withNote(order, wishLine("change", `${turn} ${long}`)) };
    expect(order.internalNote.length).toBeLessThanOrEqual(MAX_INTERNAL_NOTE);
    expect(hasProof(order)).toBe(true);
    expect(order.internalNote).toContain("Wants to cancel: cancel kar dein");
    expect(order.internalNote).toContain("Wants to change: 29 ");
    expect(order.internalNote).not.toContain("Wants to change: 0 ");
  });

  it("never loses the payment or the team's own words to what comes after", () => {
    const long = "bhai size change kar dein ".repeat(8);
    const ours = "Rang check karna. ".repeat(100).slice(0, 1_000).trim();
    let order = { internalNote: withTeamNote(noted(proofLine(PROOF, "screenshot", long, NOW)), `${ours}${ours}`) };
    expect(teamNote(order)).toHaveLength(1_000);
    for (const kind of ["cancel", "refund", "change", "keep", "again"] as const) order = { internalNote: withNote(order, wishLine(kind, long), saysPaidLine(long), failedLine({ ...PROOF, state: "failed" }, NOW)) };
    for (let hour = 0; hour < 12; hour++) order = { internalNote: withNote(order, receivedLine(hour * 100, new Date(NOW.getTime() + hour * 60 * 60_000)), settledLine("What they asked for is settled", NOW)) };
    expect(receivedPkr(order)).toBe(1_100);
    order = { internalNote: withNote(order, wishLine("cancel", long)) };
    expect(order.internalNote.length).toBeLessThanOrEqual(MAX_INTERNAL_NOTE);
    expect([hasProof(order), lastWish(order), teamNote(order).length]).toEqual([true, "cancel", 1_000]);
    // Saved once more with a chat that has a lot to say.
    const full = { internalNote: withNote(noted(), ...(["cancel", "refund", "change", "keep", "again"] as const).map((kind) => wishLine(kind, long)), saysPaidLine(long), proofLine(PROOF, "screenshot", long, NOW)) };
    const saved = { internalNote: withTeamNote(full, ours) };
    expect(saved.internalNote.length).toBeLessThanOrEqual(MAX_INTERNAL_NOTE);
    expect([hasProof(saved), teamNote(saved)]).toEqual([true, ours]);
  });
});
