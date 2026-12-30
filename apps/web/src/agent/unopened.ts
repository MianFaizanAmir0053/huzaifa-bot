import type { Language } from "@huzaifa/contracts";
import type { SentAs } from "../conversations/sent-as";
import type { ShopStatus } from "../shop/settings";
import { romanNextOpen } from "./fallback";

// A voice note nobody could make out, a video or photo that didn't open, or a file. The customer hears it at once, with
// what helps right away, and the team is asked to look: only their phone has it.

type Lines = Record<Language, string>;

const SORRY: Record<SentAs, Lines> = {
  voice: { en: "Sorry, I couldn't make out your voice note.", roman_ur: "Maazrat, aap ka voice note samajh nahi aaya.", ur: "معذرت، آپ کا وائس نوٹ سمجھ نہیں آیا۔" },
  video: { en: "Sorry, your video didn't open here.", roman_ur: "Maazrat, aap ki video yahan nahi khuli.", ur: "معذرت، آپ کی ویڈیو یہاں نہیں کھلی۔" },
  photo: { en: "Sorry, your photo didn't open here.", roman_ur: "Maazrat, aap ki photo yahan nahi khuli.", ur: "معذرت، آپ کی تصویر یہاں نہیں کھلی۔" },
  document: { en: "Sorry, I can't open files here.", roman_ur: "Maazrat, main yahan file nahi khol sakta.", ur: "معذرت، میں یہاں فائل نہیں کھول سکتا۔" },
};

const INSTEAD: Record<SentAs, Lines> = {
  voice: { en: "If you type it here, I can help you right away.", roman_ur: "Yahan likh dein to main abhi madad kar sakta hoon.", ur: "یہاں لکھ دیں تو میں ابھی مدد کر سکتا ہوں۔" },
  video: {
    en: "If you send a screenshot of the piece, I can help you right away.",
    roman_ur: "Us piece ka screenshot bhej dein to main abhi madad kar sakta hoon.",
    ur: "اس چیز کا اسکرین شاٹ بھیج دیں تو میں ابھی مدد کر سکتا ہوں۔",
  },
  photo: { en: "If you send it once more, I can help you right away.", roman_ur: "Dobara bhej dein to main abhi madad kar sakta hoon.", ur: "دوبارہ بھیج دیں تو میں ابھی مدد کر سکتا ہوں۔" },
  document: { en: "If you send a screenshot of it, I can help you right away.", roman_ur: "Us ka screenshot bhej dein to main abhi madad kar sakta hoon.", ur: "اس کا اسکرین شاٹ بھیج دیں تو میں ابھی مدد کر سکتا ہوں۔" },
};

function teamLine(sentAs: SentAs, status: ShopStatus): Lines {
  const hears = sentAs === "voice";
  const en = `our team will ${hears ? "listen to" : "look at"} it and reply here in this chat`;
  const roman = `usay ${hears ? "sun" : "dekh"} kar`;
  const urdu = `اسے ${hears ? "سن" : "دیکھ"} کر`;
  return status.open
    ? { en: `O${en.slice(1)} shortly.`, roman_ur: `Team ${roman} jald isi chat mein jawab degi.`, ur: `ٹیم ${urdu} جلد اسی چیٹ میں جواب دے گی۔` }
    : {
        en: `The shop is closed right now (${status.hoursLabel}), so ${en} ${status.nextOpenLabel}.`,
        roman_ur: `Shop abhi band hai (timing ${status.hoursLabel}), team ${romanNextOpen(status)} ke baad ${roman} isi chat mein jawab degi.`,
        ur: `دکان ابھی بند ہے (اوقات ${status.hoursLabel})، ٹیم کھلنے کے بعد ${urdu} اسی چیٹ میں جواب دے گی۔`,
      };
}

export function unopenedLine(sentAs: SentAs, language: Language, status: ShopStatus): string {
  return [SORRY[sentAs], teamLine(sentAs, status), INSTEAD[sentAs]].map((lines) => lines[language]).join(" ");
}

// For the team: why it was called in, and where to find it.
export const UNOPENED_REASON: Record<SentAs, string> = {
  voice: "Sent a voice note the bot couldn't make out",
  video: "Sent a video the bot couldn't open",
  photo: "Sent a photo the bot couldn't open",
  document: "Sent a file, such as a PDF, which the bot can't open",
};
const NAMED: Record<SentAs, string> = { voice: "voice note", video: "video", photo: "photo", document: "file" };
export const whereItIs = (sentAs: SentAs): string => `Their ${NAMED[sentAs]}: only in the chat on the bot's phone, please ${sentAs === "voice" ? "listen to" : "look at"} it.`;
