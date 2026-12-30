import { asciiDigits } from "../catalog/codes";
import { categoryOf, tokenize } from "../catalog/vocabulary";
import { withoutAddressCodes } from "./details";

// What a message about buying says, read without the AI: whether they decided, what else they ask, and how many.

// Whole words only, in Latin letters and Urdu script.
export const wholeWords = (list: string, flags = "iu"): RegExp => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${list})(?![\p{L}\p{N}])`, flags);
// "Payment kar di hai, aur delivery kab tak?": one thing after the other, with what ends each.
export const clausesOf = (text: string): string[] => text.split(/(?<=[.!?؟۔\n،]|,(?!\d))|(?=(?<![\p{L}\p{N}])(?:aur|and|but|lekin|magar|اور|لیکن|مگر)(?![\p{L}\p{N}]))/u).filter((clause) => /[\p{L}\p{N}]/u.test(clause));

const DO = String.raw`(?:kar|kr)\s*(?:do|do+|de|dein|den|dain|dijiye|dijiyega|dun|doon|dena|dejiye|lo|lein|len)|kardo|krdo|kardein|krdein|karden|krden|kardain|kardijiye|(?:karo|kro|karein|karen|krein|kren|kijiye)`;
const HAI = String.raw`(?:hai|he|hy|h|ha|tha|thi|hain|chah\w+)`;
// Never the bare word "order": "order kitne din mein aata hai?" only asks.
const DECIDES = wholeWords(
  [
    String.raw`(?:order|book|final|pack|confirm|done)\s+(?:bhi\s+)?(?:${DO})`,
    String.raw`(?:order|book|buy|purchase)\s+(?:bhi\s+)?(?:kar|kr)(?:na|ni|wana|wani|vana)\s+${HAI}`,
    String.raw`order\s+(?:dena|deni|place\s+karna|lagana)\s+${HAI}|order\s+laga\s*(?:do|dein|den)`,
    String.raw`(?:le|lay|ley)\s*(?:lun|loon|lon|lu|lo|len|lein)?\s*(?:ga|gi|ge)|le\s*(?:lunga|lungi|loonga|loongi|lenge|leinge|lo\s*ga|lo\s*gi)|(?:lena|leni|lene|mangwana|mangwani|mangana|khareedna|khareedni|kharidna|kharidni)\s+${HAI}|mangwa\s*(?:do|dein|den|dun|lein)`,
    String.raw`i(?:'?ll|\s+will|\s+would\s+like\s+to|'?d\s+like\s+to|\s+want\s+to|\s+wanna|\s+need\s+to)\s+(?:take|order|buy|purchase|get|have)|(?:want|like|wanna)\s+to\s+(?:order|buy|purchase)`,
    String.raw`place\s+(?:an?|the|my|this)?\s*order|(?:order|book|buy)\s+(?:this|it|these|them|that|now|please|plz|(?:[1-9]|10|one|two|three|four|five)\s+(?:in|of|please|plz|sizes?|for|[sml]))|confirm\s+(?:my|the|this)?\s*order`,
    String.raw`آرڈر\s*(?:کر\s*(?:دیں|دو|دیجیے|دیجئے|لیں)|کرنا\s*ہے|کرنی\s*ہے|دینا\s*ہے|کروانا\s*ہے|بک\s*کر\s*(?:دیں|دو))|(?:بک|فائنل|پیک|کنفرم)\s*کر\s*(?:دیں|دو)|لے\s*لوں\s*گ[ایے]|لے\s*لیں\s*گے|(?:لینا|لینی|منگوانا|منگوانی|خریدنا|خریدنی)\s*ہے`,
  ].join("|"),
);
const NOT_YET = wholeWords(String.raw`nahi|nhi|nahin|nai|mat|not|don'?t|won'?t|kaise|kese|how|agar|if|jab|when|soch\w*|baad|later|نہیں|مت|کیسے|اگر|جب|بعد|سوچ\S*`);

// "Order", "L order", "order please": nothing but the word, as we told them to write.
const JUST_ORDER =
  /^(?=.*(?<![\p{L}\p{N}])(?:order|آرڈر)(?![\p{L}\p{N}]))(?:[\s\p{P}\p{S}]|(?<![\p{L}\p{N}])(?:order|book|please|plz|pls|ji|jee|haan|han|yes|ok|okay|bhai|sir|size|xx?s|s|m|l|x{1,3}l|[2-5]xl|small|medium|large|\d{2}|ye|yeh|this|it|wala|wali|mein|main|آرڈر|جی|سائز|یہ)(?![\p{L}\p{N}]))+$/iu;

// "L mein bhijwa dein", "2 piece bhej do", "send it in M": the piece itself is to come.
const GIVE = String.raw`(?:do+|de|dein|den|dain|dijiye|dijiyega|dejiye|dena)`;
const HAVE_SENT = wholeWords(
  String.raw`(?:bh[ei]j[wv]a|bh[ei]j[wv]aa)\s*(?:${GIVE}|o|iye|n[aie]\s+${HAI})|(?:parcel|deliver|dispatch|courier)\s*(?:${DO})|(?:بھجوا|بھیجوا)\s*(?:دیں|دو|دیجیے|دیجئے|نا\s*ہے|نی\s*ہے)`,
);
const SEND = wholeWords(String.raw`bh[ei]j\s*(?:${GIVE}|o|iye)|بھیج\s*(?:دیں|دو|دیجیے|دیجئے)`);
const SEND_IN_ENGLISH = /^\s*(?:(?:ok|okay|yes|please|plz|pls|kindly|just|then|so|and|now|ji|bhai|sir)[\s,]+)*(?:send|ship|deliver)(?![\p{L}\p{N}])/iu;
// To look at, or to read: never a parcel. "L mein koi hoodies bhej dein" wants to see some, too.
const TO_SEE = wholeWords(
  String.raw`pics?|pix|pictures?|photos?|fotos?|images?|imgs?|tas\w*|video\w*|clips?|links?|url|web\s?site|site|page|catalog\w*|charts?|guide|details?|info\w*|accounts?|iban|number|nambar|no|address|pata|location|price\w*|rates?|qeemat|list|menu|screenshot\w*|ss|receipt|proof|payment|pais\w*|designs?|collection|variety|options?|samples?|message|msg|voice|reply|jawab|colou?rs|tracking|id|bill|slip|koi|kuch|some|any|more|mazeed|sab|sare|saray|all|${String.raw`hoodies|shirts|t-?shirts|tees|jackets|sweaters|sweatshirts|polos|caps|kurtas|tracksuits|uppers`}|تصویر\S*|تصاویر|فوٹو\S*|ویڈیو\S*|لنک|اکاؤنٹ|نمبر|قیمت|ریٹ|پتہ|ایڈریس|لسٹ|چارٹ|رسید|کوئی|کچھ|سب`,
);
const SAYS_SIZE = /(?<![\p{L}\p{N}'’])(?:xx?s|s|m|l|x{1,3}l|[2-5]xl|small|medium|large|(?:size|waist|سائز)\s*\d{2}|\d{2}\s*(?:size|waist|mein|main|me|wali|wala|سائز))(?![\p{L}\p{N}'’])/iu;
const THIS_ONE = wholeWords(String.raw`ye|yeh|yehi|yahi|wo|woh|wohi|isko|isay|ise|usko|this|it|that|wala|wali|یہ|یہی|وہ|والی|والا`);
export function sendsPiece(text: string): boolean {
  return withoutAddressCodes(asciiDigits(text)).split(/[.!?؟۔\n,،]+/).some((clause) => {
    const parcel = HAVE_SENT.test(clause);
    if ((!parcel && !SEND.test(clause) && !SEND_IN_ENGLISH.test(clause)) || NOT_YET.test(clause)) return false;
    // "2 hoodies bhej dein" are counted.
    if (quantityIn(clause) !== undefined) return !TO_SEE.test(clause.replace(COUNTED_KIND, " "));
    if (TO_SEE.test(clause)) return false;
    return SAYS_SIZE.test(clause) || (parcel && (THIS_ONE.test(clause) || tokenize(clause).some((token) => categoryOf(token))));
  });
}

// "Order kar dein", "le lunga", "I'll take it": they made up their mind. Not "order kaise karna hai?", nor "nahi lena hai".
export function decidesToOrder(text: string): boolean {
  if (JUST_ORDER.test(text) && !/[?؟]/.test(text)) return true;
  return text.split(/[.!?؟۔\n,،]+/).some((clause) => DECIDES.test(clause) && !NOT_YET.test(clause)) || sendsPiece(text);
}

// Something went wrong with an order: "your order is with our team" is no answer to that.
const COMPLAINS =
  /\b(?:nahi|nhi|nahin|nai|not|never|didn'?t|hasn'?t|haven'?t)\b[^.?!؟\n]{0,20}\b(?:mil\w*|aa?ya|aa?yi|pohanch\w*|pohonch\w*|pahunch\w*|received?|arrived?|got|get|come)\b|\b(?:galat|ghalat|wrong|kharab|damaged?|defect\w*|phat\w*|toot\w*|complain\w*|shikayat|fraud|scam|dho?ka\w*)\b|نہیں\s*(?:ملا|ملی|آیا|پہنچا)|غلط|خراب|شکایت|دھوکہ|فراڈ/iu;
export const complains = (text: string): boolean => COMPLAINS.test(text);

const ASKS_MORE = wholeWords(
  String.raw`kya|kia|kab|kitn\w*|kaise|kese|kaun\w*|kon\w*|kahan|kidhar|kyun?|agar|sakt\w*|if|can|could|do\s+you|does|is\s+(?:it|there|this)|are|how|when|what|which|where|why|who|nahi|nhi|nahin|nai|mat|not|don'?t|but|lekin|magar|soch\w*|baad\s+mein|later|cheap\w*|discount|kam\s+(?:kar|kr|price)\w*|کیا|کب|کتن\S*|کیسے|کون\S*|کہاں|کیوں|اگر|سکت\S*|نہیں|مت|لیکن|مگر|بعد|سوچ\S*|ڈسکاؤنٹ|رعایت`,
);
// "Aik aur", "M bhi": beside what they have ordered, not in its place.
const ON_TOP = wholeWords(String.raw`bhi|also|too|another|extra|as\s+well|(?:one|two|three|[1-9])\s+more|(?:ek|aik|do|teen|[1-9])\s+(?:(?:pieces?|pcs?|adad)\s+)?aur|aur\s+(?:ek|aik)|بھی|(?:ایک|دو|تین)\s+اور|اور\s+ایک|مزید`);
export const wantsOnTop = (text: string): boolean => ON_TOP.test(text);
const NEW_ORDER = wholeWords(String.raw`(?:new|naya|dusra|doosra|second|separate|alag)\s+order|(?:نیا|دوسرا|الگ)\s+آرڈر`);
export const wantsNewOrder = (text: string): boolean => ON_TOP.test(text) || NEW_ORDER.test(text);

// Is there anything in it that wants an answer, besides the order itself?
export const asksBesides = (text: string): boolean => /[?؟]/.test(text) || ASKS_MORE.test(text);

// They decided in so many words, whatever else they ask in others: "L order kar dein, delivery kab tak?". Not "L order kar
// dun to kab milega?", nor "order kar dein?".
export const plainlyOrders = (text: string): boolean =>
  (text.match(/[^.!?؟۔\n,،]+[.!?؟۔\n,،]*/gu) ?? []).some((clause) => !asksBesides(clause) && decidesToOrder(clause));

const NUMBER_WORDS: Record<string, number> = { ek: 1, aik: 1, one: 1, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5, "ایک": 1, "دو": 2, "تین": 3, "چار": 4, "پانچ": 5, do: 2 };
const numberOf = (said = ""): number => NUMBER_WORDS[said] ?? (Number(said) || 0);
const PIECES = String.raw`(?:pcs?|pieces?|pice|piece?z|peices?|adad|suits?|jor[ae]|پیس|عدد|سوٹ)`;
const KINDS = String.raw`(?:hoodies|shirts|t-?shirts|tees|jeans|jackets|sweaters|sweatshirts|trousers|pants|polos|caps|kurtas|shorts|tracksuits|uppers)`;
const COUNTED_KIND = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:\d{1,2}|two|three|four|five|teen|chaar|panch|paanch)\s+${KINDS}(?![\p{L}\p{N}])`, "giu");
const COUNTED = [
  new RegExp(String.raw`(?<![\p{L}\p{N}])(\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")})\s*${PIECES}(?![\p{L}\p{N}])`, "iu"),
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?:quantity|qty|total)\s*[:=-]?\s*(\d{1,2})(?![\p{L}\p{N}])`, "iu"),
  // "x2", "2x", never "2xl".
  /(?<![\p{L}\p{N}])[x×]\s?(\d{1,2})(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(\d{1,2})\s?[x×](?![\p{L}\p{N}])/iu,
  // "2 hoodies", not "32 jeans".
  new RegExp(String.raw`(?<![\p{L}\p{N}])(10|[2-9]|two|three|four|five|teen|chaar|panch|paanch)\s+${KINDS}(?![\p{L}\p{N}])`, "iu"),
];

// "2 order kar dein", "mujhe do chahiye", "L ki 2 bhej dein", "order 2 in L": nothing says what is counted, so a waist or
// a year is never taken for it.
const SOME = String.raw`(?:[1-9]|1\d|2[0-5]|4[89]|[5-9]\d|ek|aik|one|two|teen|three|chaa?r|four|pa{1,2}nch|five|do|ایک|دو|تین|چار|پانچ)`;
const IN_SIZE = String.raw`(?:(?:size\s+)?(?:small|medium|large|[sml])\s+(?:sizes?\s+)?(?:(?:mein|main|mai|me|wal[aei]|ki|ka|ke)\s+)?)?`;
const GIVES = String.raw`(?:(?:kar|kr|de)\s*(?:do+|dein|den|dain|dijiye|dijiyega|dena|lein|lo)|kardo|krdo|kardein|krdein|dedo|dedein)`;
// Between a number and a garment: "14 August shirts", "12 saal ke bachay ki shirt", "42 chest hoodie" count none.
const NO_PIECES = String.raw`(?:wal[aei]|sizes?|chest|waist|seena|kamar|saal|sal|years?|yrs?|no|num|number|din|days?|hours?|hrs?|ghant\w*|baje|inch\w*|in|se|ki|ke|ka|rs|rupe\w*|percent|off|jan\w*|feb\w*|mar(?:ch)?|apr\w*|may|june?|july?|aug\w*|sept?\w*|oct\w*|nov\w*|dec\w*)`;
const COUNTED_ALONE = [
  String.raw`(${SOME})\s+${IN_SIZE}(?:order|book|pack|final|confirm|آرڈر)`,
  String.raw`(${SOME})\s+(?:hi\s+|hee\s+)?${IN_SIZE}(?:chah\w+|chaiye|chaye|le\s*l\w+|l[uo]+ng[aie]|len[aie]|den[aie]|mangwa\w*|manga\w*|bh[ei]?j\S*|rakh\S*|${GIVES}|چاہی\S*|چاہئ\S*|لے\s*لوں|لوں|لین[اےی]|منگوا\S*|بھیج\S*|بھجوا\S*|کر\s*(?:دیں|دو))`,
  String.raw`(?:take|order|buy|get|want|need|send|have)\s+(?:me\s+)?(?:only\s+|just\s+)?([1-9]|1\d|2[0-5]|one|two|three|four|five)(?=\s+(?:in|of|please|plz|sizes?|for|[sml])(?![\p{L}\p{N}])|\s*(?:[.!\n]|$))`,
  String.raw`(?:${GIVES}|chah\w+|chaiye|l[uo]+ng[ai]|please|plz)\s*,?\s*([1-9]|1\d|2[0-5])(?=\s*(?:[.!\n]|$))`,
  String.raw`(${SOME})\s+(?:sizes?\s+)?(?:small|medium|large|[sml])(?!['’])`,
  String.raw`(?:small|medium|large|x{0,3}[sl]|[2-5]xl|m)\s*[,:-]?\s*([1-9]|1\d|2[0-5])(?=\s*(?:[.!\n]|$))`,
].map((pattern) => wholeWords(pattern, "giu"));
const COUNTED_GARMENTS = [
  // "2 bdg hoodies", "do caps", "2 hoodie".
  String.raw`(10|[2-9]|do|two|three|four|five|teen|chaa?r|pa{1,2}nch|دو|تین|چار|پانچ)\s+(?:(?!(?:wal[aei]|sizes?|saal|sal|years?|yrs?|no|num|number|din|days?|baje|inch|in|se|ki|ke|ka)(?![\p{L}\p{N}]))[\p{L}'’&-]+\s+){0,3}(?:${KINDS}|hoodie|shirt|t-?shirt|tee|jacket|sweater|sweatshirt|trouser|pant|polo|cap|kurta|tracksuit|upper|ہوڈی\S*|شرٹ\S*|جینز|جیکٹ\S*|کیپ\S*|ٹوپی\S*)`,
  // "20 bdg hoodies" are for the team. "32 jeans" is a waist.
  String.raw`(1[1-9]|[2-9]\d)\s+(?:(?!${NO_PIECES}(?![\p{L}\p{N}]))[\p{L}'’&-]+\s+){0,3}(?:hoodies?|shirts?|t-?shirts?|tees?|jackets?|sweaters?|sweatshirts?|polos?|caps?|kurtas?|tracksuits?|uppers?|ہوڈی\S*|شرٹ\S*|جیکٹ\S*|کیپ\S*|ٹوپی\S*)`,
].map((pattern) => wholeWords(pattern, "giu"));
// "Size 2", "no 3 wali", "the first two".
// ("L size 2" and "32 waist 2" have their size already.)
const NO_COUNT =
  /(?:(?<![\p{L}\p{N}])(?:no|num|number|nambar|nmbr|(?<!(?<![\p{L}\p{N}])(?:small|medium|large|x{0,3}[sl]|m|[2-5]xl|\d{2})\s+)(?:sizes?|chest|waist|سائز)|age|umar|umr|option|pics?|photos?|pictures?|designs?|seena|kamar|pehl\w*|first|last|akhri|aakhri|rs|pkr|order|نمبر)\s*[.:#-]?\s*|[#.,/:-])$/iu;
// "Kar do", "bhej do" ask for something: that is no two.
const DOES = /(?<![\p{L}\p{N}])(?:kar|kr|de|bh[ei]?j|bhi?jwa|bata|dikha|dekha|laga|likh|bana|mangwa|manga|rakh|nikal|chhor|chor|rehne|hata|badal|badl|book|pack|final|confirm|le|la|suna|samjha|کر|دے|بھیج|بتا|دکھا|لے|لکھ)\s*$/iu;

// The number `said` stands for after `before`, 0 when it counts nothing there: "no 2", "kar do".
export const countAfter = (before: string, said: string): number => (NO_COUNT.test(before) || ((said === "do" || said === "دو") && DOES.test(before)) ? 0 : numberOf(said));

// How many of a piece they want, and where the number stands. `alone`: a bare number may count them, too.
function countIn(text: string, alone: boolean): { number: number; at: number; said: string } | null {
  const plain = asciiDigits(text).toLowerCase();
  for (const pattern of COUNTED) {
    const match = plain.match(pattern);
    const number = numberOf(match?.[1]);
    if (match && number >= 1) return { number, at: match.index! + match[0].indexOf(match[1]!), said: match[1]! };
  }
  if (!alone) return null;
  const words = withoutAddressCodes(plain);
  for (const pattern of [...COUNTED_ALONE, ...COUNTED_GARMENTS]) {
    for (const match of words.matchAll(pattern)) {
      const said = match[1]!;
      // It stands last in "order kar dein 2", which says already what it counts.
      const first = match[0].startsWith(said);
      // "Order 12 bdg hoodies" names no order.
      const before = words.slice(0, match.index);
      const number = first ? countAfter(COUNTED_GARMENTS.includes(pattern) ? before.replace(/(?:order|آرڈر)\s*$/u, "") : before, said) : numberOf(said);
      if (number >= 1) return { number, at: match.index + (first ? 0 : match[0].lastIndexOf(said)), said };
    }
  }
  return null;
}
// "2 piece", "do pcs", "x3", "2 order kar dein".
export const quantityIn = (text: string, alone = true): number | undefined => countIn(text, alone)?.number;
// "32 waist 2 order kar dein" without the 2: the rest names the piece and its size.
export function withoutCount(text: string): string {
  const count = countIn(text, true);
  return count ? `${text.slice(0, count.at)}${text.slice(count.at + count.said.length)}`.replace(/\s+/g, " ").trim() : text;
}

// A number in an order that nobody can place: "ek mere liye, ek bhai ke liye", "2no order kar dein".
const LOOSE = wholeWords(
  String.raw`(?:[2-9]|10|two|teen|three|chaa?r|four|pa{1,2}nch|five|دو|تین|چار|پانچ)(?:\s?(?:no|nos))?(?!\s*(?:din|days?|baje|bajay|bje|saal|sal|years?|yrs?|y|week\w*|haft\w*|ghant\w*|hours?|hrs?|min\w*|km|wal[aei]|number|num|inch\w*|in|cm|%|k|hazar|hazaar|sau|so|rs|rupe\w*|pm|am|xl)(?![\p{L}\p{N}]))|dono|donon|both|couple|دونوں`,
  "giu",
);
const ONE_EACH = wholeWords(String.raw`(?:ek|aik|one|ایک)(?=[\s\S]{0,60}?(?<![\p{L}\p{N}])(?:ek|aik|one|ایک)(?![\p{L}\p{N}]))[\s\S]*?(?:liye|lie|liay|ke\s+li|for|لیے|لئے)`);
export function looseNumbersIn(text: string): number[] {
  const words = withoutAddressCodes(asciiDigits(text).toLowerCase());
  const loose = [...words.matchAll(LOOSE)].filter((match) => !NO_COUNT.test(words.slice(0, match.index)));
  // "Dono" and "couple" are two.
  return [...(ONE_EACH.test(words) ? [2] : []), ...loose.map(([said]) => numberOf(said.replace(/\s?nos?$/, "")) || 2)];
}

// "Account number bhej dein", "payment kaise karni hai".
export const ACCOUNTS = wholeWords(
  String.raw`(?:account|acount|iban|easy\s*paisa|jazz\s*cash|bank)\s*(?:no|num|number|details?|title|ka|ki)?\s*(?:kya|kia|dobara|again|bhej\w*|send|do|dein|den|share|batao|bata\w*|please|plz)|(?:send|share|give|tell)\s+(?:me\s+|us\s+)?(?:the\s+|your\s+)?(?:account|acount|bank|payment\s+details?)\b.*|(?:kahan|kidhar|(?:kis|k(?:au|o)n\s*s[aei]y?)\s+(?:account|acount|bank|number|nambar)|where)\s+(?:(?:mein|main|me|par|pe|ko)\s+)?(?:should\s+i\s+|do\s+i\s+|pay|paise|payment|bhej\w*|send|transfer|jama|deposit)\S*|(?:how|kaise|kese)\s+(?:do\s+i\s+|to\s+|should\s+i\s+)?(?:pay|payment)\S*|payment\s+(?:kaise|kese|kahan|kidhar|kis)\S*|kitn\S*\s+(?:paise|paisay|payment|amount|rupees|rs)\s+(?:bhej|send|transfer|den|kar|pay|jama)\S*|how\s+much\s+(?:do\s+i\s+|to\s+|should\s+i\s+)(?:pay|send|transfer)|total\s+kitn\S*|اکاؤنٹ\s*(?:نمبر)?\s*(?:کیا|دوبارہ|بھیج\S*|دیں|بتا\S*)?`,
);
// "Account number?", "bhai easypaisa number": nothing else in it.
const NAMES_ACCOUNT = wholeWords(String.raw`account|acount|accounts|iban|easy\s*paisa|jazz\s*cash|bank\s+details?|transfer|اکاؤنٹ|ایزی\s*پیسہ|جاز\s*کیش`);
const ONLY_ACCOUNT =
  /^(?:[\s\p{P}\p{S}]|(?<![\p{L}\p{N}])(?:accounts?|acount|iban|easy\s*paisa|jazz\s*cash|bank|online|transfer|no|num|number|details?|title|name|bhai|sir|ji|jee|g|please|plz|pls|aap|ap|aapka|apka|apna|your|the|ka|ki|ke|kya|kia|hai|اکاؤنٹ|نمبر|ایزی\s*پیسہ|جاز\s*کیش|کا|کی|کیا|ہے|بھائی|پلیز)(?![\p{L}\p{N}]))+$/iu;
export const asksForAccounts = (text: string): boolean => ACCOUNTS.test(text) || (NAMES_ACCOUNT.test(text) && ONLY_ACCOUNT.test(text));
