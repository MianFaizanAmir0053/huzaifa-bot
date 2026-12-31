import { asciiDigits } from "../catalog/codes";
import { withoutMobiles, mobilesIn } from "./details";
import { clausesOf, wholeWords as words } from "./words";

// What a customer writes about money they sent, read without the AI: the team has to hear of every payment, also where
// nothing else of the message is read.

const MONEY = String.raw`(?:pa?yme?nts?|paise|paisay|paisa|paisy|pese|pesay|pesy|amount|raqam|money|rupees?|rupay|rupaye|rs|\d[\d,]{2,}|پیسے|پیسا|پیمنٹ|ادائیگی|رقم)`;
// Between the money and what became of it: "payment abhi nahi ki", "payment kab ki thi" say something else.
const GAP = String.raw`(?:(?!(?:nahi|nhi|nahin|nai|na|not|kab|kaise|kese|agar|if|jab|نہیں|کب|اگر)(?![\p{L}\p{N}]))[^\s.!?؟۔\n]+\s+){0,4}?`;
// "Kar di hai", never "kar di jaye?" or "kar dein".
const GIVEN = String.raw`d(?:i|ia|iya|iye|iay|iey|ya|ye|yay|ie)(?!\s+ja)`;
const GONE = String.raw`g(?:ay[aie]+|a[iey]+|y[aie]+|aye|aey)`;
const DONE = [
  String.raw`(?:kar|kr|send\s*(?:kar|kr)|transfer\s*(?:kar|kr)|jama\s*(?:kar|kr)(?:wa)?|done\s*(?:kar|kr))\s*${GIVEN}`,
  String.raw`(?:bhej|bhj|bhaij|de|daal|dal)\s*${GIVEN}`,
  String.raw`(?:kar|kr|ho|bhej|de)\s*chuk[aie]`,
  String.raw`(?:transfer\s*|send\s*|deduct\w*\s*|cut\s*|kat\s*|debit\w*\s*)?ho\s*${GONE}`,
  String.raw`(?:cut|kat|katt|nikal|nikl|chal[aie]?|chale)\s*${GONE}`,
  String.raw`(?:kiye?|kiy[aei]|ki|bhej[iae]y?|transfer\s+k[iy]\w*|send\s+k[iy]\w*)\s+(?:hai|hain|hay|he|hy|h|thi|the|tha)`,
  String.raw`(?:(?:is|was|has\s+been|have\s+been|already)\s+)*(?:done|sent|made|completed?|transferred|transfered|deducted|debited|paid)`,
  String.raw`(?:کر|بھیج|دے|ٹرانسفر\s*کر|جمع\s*کر(?:وا)?)\s*(?:دی|دیا|دیے|دئیے|دیئے|چک[اےی])|(?:ہو|کٹ)\s*گئ[یے]|کی\s*(?:ہے|تھی)`,
].join("|");
const PAID = words(
  [
    `${MONEY}\\s+${GAP}(?:${DONE})`,
    // "Bhej diye hain", "transfer kar diya": of money, unless they name something else.
    String.raw`(?:bhej|bhj)\s*(?:diye|diay|diey|dye)|(?:easy\s*paisa|jazz\s*cash|bank\s+transfer|transfer|online|pay)\s*(?:se\s+)?(?:(?:kar|kr)\s*(?:${GIVEN}|chuk[aie])|ho\s*${GONE})|بھیج\s*(?:دیے|دئیے|دیئے)`,
    `(?:(?:send|transfer|jama)\\s*(?:kar|kr)|bhej|bhj)\\s*${GIVEN}\\s+(?:(?:hai|hain|he|hen|h)\\s+)?${MONEY}`,
    String.raw`(?:sent|transferred|transfered|made|did|completed|done)\s+(?:you\s+)?(?:the\s+|my\s+|your\s+|full\s+)*(?:pa?yme?nt|money|amount|transfer|rs|rupees)`,
    String.raw`(?:account\s+se|mere|mera|meray)\s+(?:\S+\s+){0,2}?(?:cut|kat|katt|deduct\w*)\s*(?:ho\s*)?${GONE}`,
    "paid",
  ].join("|"),
);
// "Delivery free hai ya paid?", "paid delivery": that isn't theirs. Nor is a parcel, an address or a photo that was sent.
const OTHER_THINGS = words(
  String.raw`(?:un|pre)-?paid|paid\s+(?:\S+\s+)?(?:delivery|shipping|exchange|return|service|hoti|hota|hai\s+ya)|(?:delivery|shipping|exchange|return|charges?|free|ya|or)\s+(?:\S+\s+)?paid|(?:parcel|order|address|pata|pics?|pictures?|photos?|tasv\w*|number|details?|naa?m|name|size|link|message|msg|voice|video)\s+(?:\S+\s+)?(?:bhej|bhj|send|sent)\S*|(?:پارسل|آرڈر|پتہ|ایڈریس|تصویر|نمبر|نام)\s+(?:\S+\s+)?بھیج\S*`,
);
const ONLY_IF = words(String.raw`agar|if|اگر|(?:kar|kr|ho|bhej)\s*(?:${GIVEN}|${GONE})\s+(?:to|tou|tho|tb|tab|phir|ke\s+baad|then)|after|once|baad|بعد`);
// "Payment mil gayi?" only asks one who has paid.
const ARRIVED = words(
  String.raw`${MONEY}\s+(?:aap\s*ko\s+|apko\s+)?(?:(?:mil|pohanch|pohonch|pahunch|aa?|receive\w*|confirm\w*|check|verify)\s*(?:ho\s*)?(?:${GONE}|hu[ie]|(?:kar|kr)\s*l[ie]\w*)|received|verified|confirmed)(?!\s+(?:to|tou|tho|phir|ke\s+baad|then|par|pe))|(?:did|have)\s+you\s+(?:\S+\s+)?(?:receive|received|get|got|check|checked)\s+(?:the\s+|my\s+)?(?:pa?yme?nt|money|amount)|(?:got|received)\s+(?:the\s+|my\s+)?(?:pa?yme?nt|money)|(?:پیسے|پیمنٹ|رقم|ادائیگی)\s+(?:مل|پہنچ|آ|چیک\s*ہو)\s*گئ[یے]`,
);

// "0312 9876543 se bheje hain": where the money came from.
const SENT_FROM = words(String.raw`(?:\+?92|0)\s?-?3\d{2}[\s-]?\d{3}[\s-]?\d{4}\s+(?:wal[ei]\s+)?(?:se|sy|from)\s+(?:\S+\s+){0,2}?(?:bhej\S*|kiy\S*|ki|kar\S*|transfer\S*|send|sent|pay\S*|pais\S*)`);

const claims = (clause: string): boolean => (PAID.test(clause) && !OTHER_THINGS.test(clause) && !ONLY_IF.test(clause) && !/[?؟]\s*$/.test(clause)) || ARRIVED.test(clause);
export const saysPaid = (text: string): boolean => {
  const plain = asciiDigits(text);
  return clausesOf(plain).some(claims) || (SENT_FROM.test(plain) && !/[?؟]/.test(plain));
};
// "Payment kar raha hun", "kal kar dunga": the AI may take that for paid.
const NOT_YET = words(String.raw`(?:d|kar|bhej)(?:un|oon|on|u)\s*g[aie]|raha|rahi|rahe|(?:kar|kr|bhej|de)t[aie]|will|going\s+to|nahi|nhi|nahin|not|agar|if|baad|later|نہیں|اگر|گا|گی`);
export const notYetPaid = (text: string): boolean => NOT_YET.test(text) && !saysPaid(text);

// "TID 12345678901", "Trx ID: 28123456789", "ref no FT26283…": by it the payment is found in the account.
const REFERENCE = words(
  String.raw`(?:t\s?\.?\s?id|trx|trxn|txn|trans(?:action)?|ref(?:erence)?|rrn|stan|utr)(?:\s*\.?\s*(?:id|no|num(?:ber)?|code))?[\s:.#=-]*(?:(?:hai|is|ye|yeh)[\s:.#=-]+)*([a-z0-9-]*\d[a-z0-9-]*)`,
  "giu",
);
export const referenceIn = (text: string): string | null => [...asciiDigits(text).matchAll(REFERENCE)].map(([, id]) => id!).find((id) => id.replace(/\D/g, "").length >= 6) ?? null;
// What a bank or a wallet writes about it: "You have sent Rs 2,750 to … via Easypaisa."
const AMOUNT = /(?<![\p{L}\p{N}])(?:rs|pkr)\.?\s*\d[\d,]*(?:\.\d+)?|(?<![\p{L}\p{N}])\d[\d,]*(?:\.\d+)?\s*(?:rs|pkr|rupees)(?![\p{L}\p{N}])/iu;
const MOVED = words("sent|transferred|debited|deducted|paid|transfer|transaction|successful(?:ly)?");
const TO_SOMEONE = words(String.raw`to|from|via|a/?c|account|acc|wallet`);
const OWN_WORDS = words(String.raw`i|we|i'?ve|main|maine|mene|mein|hum|ne|hai|hain|diy[aei]|di|kar|kr|bhai|sir|please|plz|check`);
export function isBankMessage(text: string): boolean {
  const plain = asciiDigits(text);
  return plain.length >= 30 && AMOUNT.test(plain) && MOVED.test(plain) && TO_SOMEONE.test(plain) && !OWN_WORDS.test(plain);
}
// As good as a screenshot.
export function showsPayment(text: string): boolean {
  const plain = asciiDigits(text);
  return referenceIn(plain) !== null || isBankMessage(plain);
}

const SHOT = String.raw`(?:screen\s*shots?|s\.?s|receipts?|slips?|proof|snap|اسکرین\s*شاٹ|رسید)`;
const NO = String.raw`(?:nahi|nhi|nahin|nai|not|no|can'?t|cannot|couldn'?t|don'?t|didn'?t|without|bina|bagair|baghair|نہیں|بغیر)`;
export const lacksScreenshot = (text: string): boolean => words(String.raw`${SHOT}(?:\s+\S+){0,3}?\s+${NO}|${NO}\s+(?:\S+\s+){0,3}?${SHOT}`).test(text);

// "Kar di hai", "bhej diye", "ho gayi", "sent": right below our request for the payment, it can only be about that.
const JUST_DONE = /^(?:[\s\p{P}\p{S}]|(?<![\p{L}\p{N}])(?:ji|jee|haan|han|yes|ok|okay|bhai|sir|main|maine|mene|mein|ne|i|have|it|its|is|abhi|just|now|kar|kr|kardi|krdi|kardiya|krdiya|kardia|krdia|kardiye|krdiye|bhej|bhejdi|bhejdiya|bhejdiye|diya|dia|diye|di|dye|diay|send|sent|transfer|transferred|done|ho|hogaya|hogayi|hogya|hogyi|hogai|gaya|gayi|gai|gya|gyi|gay|gaye|hai|hain|he|h|check|karo|karlo|karlein|krlein|lein|lo|please|plz|pls|thanks|shukriya|جی|ہاں|کر|بھیج|دی|دیا|دیے|ہو|گئی|گیا|ہے|ہیں)(?![\p{L}\p{N}]))+$/iu;
const FINISHED = words(DONE);
export const saysDone = (text: string): boolean => JUST_DONE.test(text) && FINISHED.test(text) && !/[?؟]/.test(text);
// "Done" may as well be a yes.
export const onlyDone = (text: string): boolean => /^[^\p{L}\p{N}]*(?:ok(?:ay)?\s+)?done[^\p{L}\p{N}]*$/iu.test(text);

// What they write around it: "bhai check kar lein aur ab parcel bhej dein".
const AROUND_IT =
  /^(?:[\s\p{P}\p{S}\p{Nd}]|(?<![\p{L}\p{N}])(?:bhai|bhaijan|sir|ji|jee|g|please|plz|pls|kindly|check|chek|cheak|verify|dekh|dekho|kar|kr|karo|karlo|karlein|krlein|karlain|kardein|krdein|kardo|krdo|karwa|lein|len|lain|lo|dein|den|dain|do|de|dijiye|dijiyega|ab|abhi|jaldi|jald|order|parcel|confirm|final|pack|dispatch|deliver|bhej|bhejo|bhejein|bhejwa|bhijwa|send|ship|it|my|the|mera|meri|mere|now|ok|okay|theek|thik|hai|hain|he|h|thanks|thank|you|shukriya|shukria|jazakallah|screenshot|ss|ye|yeh|this|is|here|and|aur|app|karke|krke|ke|bata|bta|batao|batana|batadein|btadein|tell|me|let|know|bheje|bheja|bheji|kiye|kiya|kiyay|number|from|via|wale|wala|bank|easypaisa|jazzcash|account|se|main|mein|maine|mene|ne|amount|total|rs|pkr|rupees|only|fee|بھائی|چیک|کر|لیں|دیں|اب|آرڈر|پارسل|بھیج|شکریہ|اور)(?![\p{L}\p{N}]))*$/iu;
// The message without what it says of the payment: "payment kar di hai, address House 7 kar dein". A bank's own message
// is no part of what they want.
export function withoutPaid(text: string): string {
  if (isBankMessage(text)) return "";
  const lines = text.split("\n").filter((line) => !isBankMessage(line));
  const left = clausesOf(lines.join("\n"))
    .filter((clause) => !saysPaid(clause) && !showsPayment(clause) && !lacksScreenshot(clause))
    .join("")
    .replace(/^[\s,،.]*(?:aur|and|lekin|but|اور)\s+/iu, "")
    .trim();
  return AROUND_IT.test(left) ? "" : left;
}

// The number of the shop's own wallet is never the parcel's.
export function withoutShops(text: string, accounts: string): string {
  const shops = new Set(mobilesIn(accounts));
  return shops.size ? withoutMobiles(text, (phone) => shops.has(phone)) : text;
}
// One written with money is where it went or came from, unless it is said to be for the parcel.
const FOR_THE_PARCEL = /(?:phone|mobile|cell|contact|whats\s?app|call|parcel|delivery)[^\n\d]{0,24}$/iu;
export const withoutPayers = (text: string): string => withoutMobiles(text, (_phone, before) => !FOR_THE_PARCEL.test(before));

// "Ye payment ka screenshot lag raha hai": what a reply says of a picture. Not "payment ka screenshot bhej dein".
const PROOF = words(
  String.raw`payment\s*(?:ka|ki|wala|wali)?\s*(?:screenshot|ss|proof|receipt|rasee?d|slip)|(?:screenshot|receipt|proof)\s+(?:of|for)\s+(?:the|your|a)\s+(?:payment|transfer)|(?:پیمنٹ|ادائیگی)\s*(?:کا|کی)?\s*(?:سکرین\s*شاٹ|اسکرین\s*شاٹ|رسید)`,
);
const TO_COME = words(String.raw`bh[ei]j\S*|send|share|kar\s*ke|karke|after|once|بھیج\S*`);
export const seesPayment = (reply: string): boolean => reply.split(/[.!?؟۔\n,،]+/).some((part) => PROOF.test(part) && !TO_COME.test(part));
