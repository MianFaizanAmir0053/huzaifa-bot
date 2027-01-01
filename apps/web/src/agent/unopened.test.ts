import type { InboundMessage, Language } from "@huzaifa/contracts";
import { describe, expect, it } from "vitest";
import { bot, card, hoodie, jeans, order, plainHoodie, reply, said, turn } from "./test-chat";
import { unopenedLine } from "./unopened";

// Voice notes and videos: heard and seen like text and photos, and what happens when they can't be.

type Sent = Partial<InboundMessage> & { usuallyWrites?: Language; firstContact?: boolean };
const send = (text: string, { usuallyWrites, firstContact, ...message }: Sent, answers?: Response[], request?: string, history = [said("salam")]) =>
  turn(text, history, answers, true, [hoodie, plainHoodie, jeans], undefined, undefined, request, { message, usuallyWrites, firstContact });
const video: Sent = { type: "image", media: { objectPath: "messages/a/b.jpg", mimeType: "image/jpeg", sizeBytes: 3 }, fromVideo: true };

const NOT_HEARD = "Maazrat, aap ka voice note samajh nahi aaya. Team usay sun kar jald isi chat mein jawab degi. Yahan likh dein to main abhi madad kar sakta hoon.";

describe("a voice note that was written down", () => {
  it("is answered like a typed message, and the model and the team know that it was said", async () => {
    const words = "bhai BDG hoodie L mein order karni hai, COD hai?";
    const spoken = await send(words, { spoken: true }, [order("BDG Hoodie, size L")]);
    expect(spoken.bodies[0]).toContain("They said this in a voice note");
    expect(spoken.alert).toContain("Reason: Wants to order: BDG Hoodie, size L");
    expect(spoken.alert).toContain(`Said in a voice note: "${words}"`);
    const typed = await send(words, {}, [order("BDG Hoodie, size L")]);
    expect(typed.bodies[0]).not.toContain("voice note");
    expect(typed.alert).toContain(`Message: "${words}"`);
    expect(spoken.said).toBe(typed.said);
  });

  it("gets its answer in Urdu script when they type in it, though the words came in Latin letters", async () => {
    expect((await send("bhai hoodie dikhao", { spoken: true, usuallyWrites: "ur" })).said).toMatch(/[؀-ۿ]/);
    expect((await send("bhai hoodie dikhao", { usuallyWrites: "ur" })).said).not.toMatch(/[؀-ۿ]/);
    const asked = await send("bhai hoodie dikhao", { spoken: true, usuallyWrites: "ur" }, [reply({ language: "ur", messages: ["جی، یہ دیکھیں 👇"], show_products: ["P1"] })]);
    expect(asked.bodies[0]).toContain("REPLY LANGUAGE: Urdu script");
    // English said is English meant.
    expect((await send("do you have a hoodie in L?", { spoken: true, usuallyWrites: "ur" })).said).not.toMatch(/[؀-ۿ]/);
  });
});

describe("a voice note nobody could make out", () => {
  it("is owned up to without asking the model, and the team listens to it", async () => {
    const { said: answer, alert, bodies } = await send("", { unopened: "voice" }, []);
    expect(answer).toBe(NOT_HEARD);
    expect(bodies).toEqual([]);
    expect(alert).toContain("Reason: Sent a voice note the bot couldn't make out");
    expect(alert).toContain("Their voice note: only in the chat on the bot's phone, please listen to it.");
    expect(alert).not.toContain("Message:");
  });

  it("is answered in the language of the chat, and says who answers at the first contact", async () => {
    expect((await send("", { unopened: "voice", usuallyWrites: "en" })).said).toBe("Sorry, I couldn't make out your voice note. Our team will listen to it and reply here in this chat shortly. If you type it here, I can help you right away.");
    expect((await send("", { unopened: "voice", usuallyWrites: "ur" })).said).toContain("وائس نوٹ");
    expect((await send("", { unopened: "voice", firstContact: true }, undefined, undefined, [])).said).toBe(`${NOT_HEARD}\n\n(Main shop ka automated assistant hoon — kisi insaan se baat karni ho to "human" likh dein.)`);
  });

  it("says sorry when the answer comes late, once", async () => {
    const late = { occurredAt: "2026-09-28T14:00:00.000Z" };
    expect((await send("", { unopened: "voice", ...late })).said).toBe(`Maazrat, jawab mein der ho gayi.\n\n${NOT_HEARD}`);
    expect((await send("BDG hoodie dikhao", { unopened: "photo", ...late })).said.match(/der ho gayi/g)).toHaveLength(1);
  });

  it("doesn't call the team again while it is on its way, but an order after it does", async () => {
    const reason = "Sent a voice note the bot couldn't make out";
    const again = await send("", { unopened: "voice" }, undefined, reason);
    expect(again.said).toBe(NOT_HEARD);
    expect(again.alert).toBe("");
    expect((await send("BDG hoodie L mein order karni hai", {}, [order("BDG Hoodie, size L")], reason)).alert).toContain("Reason: Wants to order: BDG Hoodie, size L");
  });
});

describe("a file, such as a PDF", () => {
  it("is never left without an answer: the team looks at it, and a screenshot helps at once", async () => {
    const { said: answer, alert, bodies } = await send("", { unopened: "document" }, []);
    expect(answer).toBe("Maazrat, main yahan file nahi khol sakta. Team usay dekh kar jald isi chat mein jawab degi. Us ka screenshot bhej dein to main abhi madad kar sakta hoon.");
    expect(bodies).toEqual([]);
    expect(alert).toContain("Reason: Sent a file, such as a PDF, which the bot can't open");
    expect(alert).toContain("Their file: only in the chat on the bot's phone, please look at it.");
  });
});

describe("a photo or video that didn't open", () => {
  it("doesn't keep the words sent with it from being answered", async () => {
    const { said: answer, alert, bodies } = await send("BDG hoodie kitne ki hai?", { unopened: "photo" }, [reply({ messages: ["Ji, qeemat ye hai 👇"], show_products: ["P1"] })]);
    expect(bodies[0]).toContain("They also sent a photo that didn't open");
    expect(answer).toMatch(/^Ji, qeemat ye hai 👇\n\n\*BDG Hoodie\*/);
    expect(answer).toMatch(/\nMaazrat, aap ki photo yahan nahi khuli\. Team usay dekh kar jald isi chat mein jawab degi\. Dobara bhej dein to main abhi madad kar sakta hoon\.$/);
    expect(alert).toContain("Reason: Sent a photo the bot couldn't open");
    expect(alert).toContain('Message: "BDG hoodie kitne ki hai?"');
    expect(alert).toContain("Their photo: only in the chat on the bot's phone, please look at it.");
  });

  it("is all there is to say when the words are only about it", async () => {
    const sorry = "Maazrat, aap ki photo yahan nahi khuli. Team usay dekh kar jald isi chat mein jawab degi. Dobara bhej dein to main abhi madad kar sakta hoon.";
    expect((await send("ye wali hai?", { unopened: "photo" })).said).toBe(sorry);
    expect((await send("ye wali hai?", { unopened: "photo" }, undefined, "Asks for a person")).said).toBe(sorry);
    expect((await send("ye wali hai?", { unopened: "photo", firstContact: true }, undefined, undefined, [])).said).toMatch(/kar sakta hoon\.\n\n\(Main shop ka automated assistant hoon/);
    // Words they can answer still get their answer first.
    expect((await send("BDG hoodie dikhao", { unopened: "photo" })).said).toMatch(/BDG Hoodie[^]*yahan nahi khuli/);
  });

  it("asks for a screenshot instead of the video, and says when the shop opens", async () => {
    expect((await send("", { unopened: "video", usuallyWrites: "en" })).said).toContain("your video didn't open here. Our team will look at it and reply here in this chat shortly. If you send a screenshot of the piece");
    const closed = { open: false, hoursLabel: "11am–10pm", nowLabel: "9am", nextOpenLabel: "today at 11am" };
    expect(unopenedLine("video", "en", closed)).toContain("The shop is closed right now (11am–10pm), so our team will look at it and reply here in this chat today at 11am.");
    expect(unopenedLine("voice", "roman_ur", closed)).toContain("Shop abhi band hai (timing 11am–10pm), team aaj 11am ke baad usay sun kar isi chat mein jawab degi.");
  });
});

// The hoodie they were shown is not the piece in the picture they send next.
describe("a picture sent after a card", () => {
  const shown = [said("hoodie dikhao"), bot("Ji, ye dekhein 👇"), card(hoodie)];
  const photo: Sent = { type: "image", media: { objectPath: "messages/a/b.jpg", mimeType: "image/jpeg", sizeBytes: 3 } };
  const sees = (more: Record<string, unknown> = {}) => [reply({ picture: { shows: "red jacket", text: "" }, messages: ["Ji zaroor."], ...more })];

  it("is what they order, for the team and for the model", async () => {
    const words = "ye order karni hai, L size";
    const rules = await send(words, photo, undefined, undefined, shown);
    expect(rules.alert).toContain("Reason: Wants to order the piece in the picture they sent (AI unavailable)");
    expect(rules.alert).not.toContain("BDG");
    const { alert, bodies } = await send(words, photo, sees(), undefined, shown);
    expect(bodies[0]).toContain('is the piece in the picture, never one you showed before');
    expect(bodies[0]).not.toMatch(/They want to order P\d/);
    expect(alert).toContain("Reason: Sent a picture, which piece is it? red jacket. They'd like to buy it");
    expect(alert).not.toContain("BDG");
  });

  it("is told apart from the closest pieces, which the team sees as such", async () => {
    const { said: answer, alert } = await send("", photo, sees({ messages: ["Ye hamare paas hai 👇"], show_products: ["P1"] }), undefined, shown);
    // Its card goes along again, though it was just sent.
    expect(answer).toMatch(/^Is se milte julte ye hain 👇[^]*\*BDG Hoodie\*/);
    expect(alert).toContain("Closest we showed them: BDG Hoodie (11111), Rs 2,500");
    expect(alert).not.toMatch(/^Product:/m);
    // None shown: the kind of piece alone makes the only hoodie in sight no guess.
    const none = await send("", photo, sees({ picture: { shows: "green hoodie", text: "Hoodies" } }), undefined, shown);
    expect(none.alert).toContain("which piece is it? green hoodie");
    expect(none.alert).not.toContain("BDG");
  });

  it("is what price, size, colour and fabric are asked of, also when it didn't open", async () => {
    for (const words of ["ye kitne ki hai?", "ye L mein hai?", "ye black mein hai?", "iska fabric kaisa hai?", "aur dikhao"]) {
      const lost = await send(words, { unopened: "photo" }, [], undefined, shown);
      expect(lost.said, words).toMatch(/^Maazrat, aap ki photo yahan nahi khuli\.[^\n]*$/);
      expect(lost.alert, words).toContain("Reason: Sent a photo the bot couldn't open");
      expect(lost.alert, words).toContain(`Message: "${words}"`);
      expect(lost.alert, words).not.toContain("BDG");
      expect((await send(words, photo, undefined, undefined, shown)).said, words).not.toMatch(/BDG|511/);
    }
  });

  it("stays the piece they mean until another comes up", async () => {
    const waiting = [...shown, { ...said(""), contentType: "image" as const, mediaPath: "messages/a/b.jpg" }, bot("Maine team se pooch liya hai ke ye kaunsa piece hai.")];
    const next = (words: string, answers?: Response[]) => send(words, {}, answers, "Sent a picture, which piece is it? red jacket", waiting);
    expect((await next("L size order kar dein")).alert).toMatch(/Reason: Wants to order the piece in the picture they sent \(AI unavailable\)(?![^]*BDG)/);
    for (const words of ["ye kitne ki hai?", "L"]) expect((await next(words)).said, words).toMatch(/^Hamari team ko aap ka message mil chuka hai/);
    expect((await next("ye kitne ki hai?", [reply({ messages: ["Team bata degi."] })])).bodies[0]).toContain("The team is still finding out which piece their last picture shows");
    // A piece they name, or that was shown since, is meant again.
    expect((await next("BDG hoodie L mein hai?")).said).toContain("BDG Hoodie");
    expect((await send("L", {}, undefined, undefined, [...waiting, said("BDG hoodie dikhao"), bot("Ji, ye dekhein 👇"), card(hoodie)])).said).toContain("BDG Hoodie");
  });

  it("doesn't stand in the way of the size we asked for, nor of a card they reply to", async () => {
    const asked = [said("BDG hoodie order karni hai"), bot("Aap kaunsa size pehente hain? Pata na ho to apna chest inches mein bata dein.")];
    expect((await send("L", photo, undefined, undefined, asked)).alert).toMatch(/Wants to order[^]*BDG Hoodie/);
    expect((await send("ye order karni hai, L size", { ...photo, quoted: ["*BDG Hoodie*\nQeemat: Rs 2,500"] }, undefined, undefined, shown)).alert).toMatch(/Wants to order[^]*Product: BDG Hoodie/);
  });
});

describe("a video", () => {
  it("is looked at like a picture, and called a video by everybody", async () => {
    const { said: answer, alert, bodies } = await send("", { ...video, usuallyWrites: "en" }, [reply({ language: "en", picture: { pieces: ["grey puffer jacket"], text: "NAUTICA" }, messages: ["Nice jacket!"] })]);
    expect(JSON.parse(bodies[0]!).generationConfig.responseJsonSchema.properties.picture.required).toEqual(["pieces", "text"]);
    expect(bodies[0]).toContain("They sent a video (the picture shows moments of it) and wrote nothing with it");
    expect(bodies[0]).toContain("The customer also sent a video. You see moments of it in one picture");
    expect(bodies[0]).toContain("When it has several pieces and they didn't say which one, ask that before any size");
    expect(answer).toMatch(/^Nice jacket! I've asked our team which piece it is\./);
    expect(alert).toContain('Reason: Sent a video, which piece is it? grey puffer jacket (written in it: "NAUTICA")');
    expect(alert).toContain("Their video: in the chat on the bot's phone, or moments of it in the admin under Conversations.");
  });

  // The shop's own videos show one piece after another.
  it("with several pieces gets the question which one, before any card or size", async () => {
    const seen = { pieces: ["grey puffer jacket", "green hoodie", "grey puffer"], text: "Winter stock" };
    const { said: answer, alert, sent } = await send("", { ...video, usuallyWrites: "roman_ur" }, [reply({ picture: seen, messages: ["Is se milte julte ye hain 👇", "Size kya chahiye?"], show_products: ["P1"] })]);
    expect(answer).toMatch(/^Aap ki video mein ye nazar aa rahe hain: grey puffer jacket, green hoodie\. Aap ko kaunsa piece chahiye\?\n\nMaine team se pooch liya hai/);
    expect(sent).toHaveLength(1);
    expect(alert).toContain('Reason: Sent a video, which piece is it? grey puffer jacket; green hoodie (written in it: "Winter stock")');
    // Said once, with who answers, to someone new.
    const first = await send("", { ...video, firstContact: true }, [reply({ picture: seen, messages: ["Hello!"] })], undefined, []);
    expect(first.said).toMatch(/kaunsa piece chahiye\?\n\nMaine team se[^]*\n\n\(Main shop ka automated assistant hoon/);
  });

  it("gets the card of the piece it names, and the question which of its pieces they want", async () => {
    const { said: answer, alert } = await send("", { ...video, usuallyWrites: "en" }, [
      reply({ language: "en", picture: { pieces: ["grey hoodie", "blue jeans"], text: "BDG hoodies" }, messages: ["This is our BDG Hoodie 👇 What size do you need?"], show_products: ["P2"] }),
    ]);
    expect(answer).toMatch(/^This is our BDG Hoodie 👇\n[^]*\*BDG Hoodie\*[^]*\nI can see these in your video: grey hoodie, blue jeans\. Which one do you want\?$/);
    expect(answer).not.toMatch(/what size|you may also like/i);
    expect(alert).toBe("");
  });

  it("is answered as asked when they say which one", async () => {
    const { said: answer } = await send("hoodie wali kitne ki hai?", { ...video, usuallyWrites: "roman_ur" }, [reply({ picture: { pieces: ["blue jeans", "grey hoodie"], text: "BDG hoodies" }, messages: ["Ji, qeemat ye hai 👇"], show_products: ["P1"] })]);
    expect(answer).toMatch(/^Ji, qeemat ye hai 👇/);
    expect(answer).not.toContain("nazar aa rahe hain");
  });

  // After "which one do you want?": the piece they pick is the one in the video, never the one whose card went with it.
  describe("whose pieces we asked about", () => {
    const theirs = { ...said(""), contentType: "image" as const, mediaPath: "messages/a/b.jpg", sentAs: "video" as const };
    const question = "Aap ki video mein ye nazar aa rahe hain: grey hoodie, blue jeans. Aap ko kaunsa piece chahiye?";
    const recognised = [theirs, bot("Ji, ye hamari BDG Hoodie hai 👇"), card(hoodie), bot(question)];
    const unknown = [theirs, bot(`${question}\n\nMaine team se pooch liya hai ke ye kaunsa piece hai.`)];
    const request = "Sent a video, which piece is it? grey hoodie; blue jeans";

    it("answers about the card when it's the piece they pick", async () => {
      for (const words of ["pehli wali L", "hoodie wali, L"]) expect((await send(words, {}, undefined, undefined, recognised)).said, words).toMatch(/^\*BDG Hoodie\* mein L size available hai/);
      const { alert } = await send("pehli wali order kar dein, L", {}, undefined, undefined, recognised);
      expect(alert).toMatch(/Reason: Wants to order[^]*Product: BDG Hoodie[^]*Size: L/);
    });

    it("shows the closest to any other, and the team finds out which it is", async () => {
      for (const words of ["doosri wali", "2", "jeans wali, 32", "doosri wali ka fabric kaisa hai?"]) {
        const { said: answer, alert } = await send(words, { usuallyWrites: "roman_ur" }, undefined, undefined, recognised);
        expect(answer, words).toMatch(/^Is se milte julte ye hain 👇\n[^]*Levi's 511[^]*Maine team se pooch liya hai ke ye kaunsa piece hai/);
        expect(answer, words).not.toContain("BDG");
        expect(alert, words).toContain("Reason: Sent a video, which piece is it? blue jeans (AI unavailable)");
        expect(alert, words).toContain("Closest we showed them: Levi's 511 Black Jeans");
        expect(alert, words).toContain("Their video: in the chat");
      }
      const { said: answer, alert, bodies } = await send("doosri wali", {}, [reply({ messages: ["Sorry, blue jeans hamare paas nahi hai.", "Ye dekhein 👇"], show_products: ["P1"] })], undefined, recognised);
      expect(bodies[0]).toContain("They want the blue jeans in their video, of the pieces you saw in it");
      expect(JSON.parse(bodies[0]!).generationConfig.responseJsonSchema.properties.picture).toBeUndefined();
      expect(answer).not.toContain("nahi hai");
      expect(answer).toContain("Maine team se pooch liya hai ke ye kaunsa piece hai");
      expect(alert).toMatch(/Reason: Sent a video, which piece is it\? blue jeans\n/);
    });

    it("passes on an order for one the team still has to find, also while it looks", async () => {
      const words = "doosri wali order kar dein, 32";
      for (const [history, asked] of [[recognised, undefined], [unknown, request]] as const) {
        const rules = await send(words, {}, undefined, asked, history);
        expect(rules.alert).toContain("Reason: Wants to order the blue jeans in their video (AI unavailable)");
        const model = await send(words, {}, [reply({ messages: ["Ji zaroor."], handoff: { requested: true, reason: "Wants to order: BDG Hoodie, size 32" } })], asked, history);
        expect(model.alert).toMatch(/Reason: Sent a video, which piece is it\? blue jeans\. They'd like to buy it\n/);
        for (const { alert } of [rules, model]) {
          expect(alert).not.toContain("BDG");
          expect(alert).toContain(`Message: "${words}"`);
        }
      }
      // A question alone calls nobody twice.
      expect((await send("doosri wali kitne ki hai?", {}, undefined, request, unknown)).alert).toBe("");
    });
  });

  it("goes to the team without the AI", async () => {
    const first = await send("", video);
    expect(first.said).toMatch(/^Thanks for the video!|^Video ka shukriya!/);
    expect(first.alert).toContain("Reason: Sent a video, which piece is it? (AI unavailable)");
    expect((await send("", { ...video, usuallyWrites: "roman_ur" }, undefined, "Sent a video, which piece is it? a grey jacket")).said).toBe("Video ka shukriya! Hamari team ye video bhi dekh legi aur isi chat mein bata degi.");
  });
});
