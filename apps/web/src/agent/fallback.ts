import type { Language } from "@huzaifa/contracts";
import { garmentSaid, hasProductIntent, hasSizeInStock, hasUnknownSizes, inStockSizes, isInStock, type CatalogItem, type CatalogOverview, type SearchFilters, type SearchResult } from "../catalog/search";
import { traitsOf } from "../catalog/traits";
import { only } from "../orders/read";
import { asksForAccounts } from "../orders/words";
import type { ShopStatus } from "../shop/settings";
import { refFor, type DraftReply, type ProductRefs } from "./compose";
import { asksSize } from "./fit";
import type { FollowUp } from "./follow-ups";
import { CLOSEST_LINE } from "./pictures";

// Rule-based replies for when Gemini is unavailable. Still never dead-ends: greets small talk,
// shows matches or the closest items, and otherwise lists what the shop has with one question.

const ROMAN_URDU_WORDS =
  /^(kya|kia|hai|ha|hain|hy|mujhe|muje|mjhe|chahiye|chahye|dikhao|dikha|rang|qeemat|keemat|kitne|kitna|mein|aap|apke|apka|paas|koi|kuch|bhai|yaar|yr|acha|theek|thik|nahi|nhi|haan|kaise|kese|ho|hoga|wala|wali|abhi|kab|kahan|kyun|kar(?:na|ne|ni|wana|wani|wa)|kr(?:na|ne|ni|do|dein|den)|baat|bata|batao|salam|assalam|shukriya|jazakallah|laal|kala|kaala|neela|hara|safaid|kameez|jora|sahi|bilkul|zaroor|raha|rahi|karo|kro|dein|lena|lene|leni|dene|hoon|kaun|konsa|konsi|kaunsa|kaunsi|jaldi|dono|ka|ki|ke|ko|se|ji|jee|aur|lekin|magar|bohat|bahut|sirf|yeh|ye|woh|wo|bhi|dekhein|dekh|lein|mil|jayega|jayegi|karein|karen|kijiye|chahta|chahti|wala|wale|kar|kardo|kardein|lunga|lungi|lena|dena|rehne|milega|milegi|chahie|dikhayen|dikhaen|bhejo|kitni|bataen|bataein|batayen|bhej|bhejdo|dekha|dekho|yehi|yahi|mera|meri|mere|dikh\w+|batay\w+|bhej\w*|chah\w+|pehe?n\w*|pehan\w*|samjh\w*|mangwa\w*|liye|liay|saal|mahin\w+|uma?r|bach+(?:a|i|e|ay|y|on|iyon|iyan)|bet(?:a|i|e|ay|on|iyon|iyan)|kap(?:ray|re|de|day))$/i;

// "Is me L size he?": spelled with words that are English too.
const ROMAN_URDU_PHRASES = /\b(?:is|us|in)\s+me\b|(?<!\b(?:is|was|does|did|can|will))\s(?:he|h)(?=\s*(?:[?!.,]|$))/gi;

export function detectLanguage(text: string, fallback: Language = "en"): Language {
  if (/[؀-ۿ]/.test(text)) return "ur";
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.length === 0) return fallback;
  if (isRomanUrdu(text, words)) return "roman_ur";
  // Product words dilute it ("please krdo order nike hoodie size L"): with no English around, one word is enough.
  return words.some((word) => ROMAN_URDU_WORDS.test(word)) && !words.some((word) => ENGLISH_WORDS.has(word) && !ALSO_URDU.has(word)) ? "roman_ur" : "en";
}

// One stray match in a long English sentence isn't Roman Urdu; short messages need just one.
function isRomanUrdu(text: string, words: readonly string[]): boolean {
  const urduish = words.filter((word) => ROMAN_URDU_WORDS.test(word)).length + (text.match(ROMAN_URDU_PHRASES)?.length ?? 0);
  return urduish >= 2 || (urduish === 1 && urduish / words.length >= 0.25);
}

// "Assalam o alaikum, do you have hoodies?" is English: a salaam before more words shows no language.
const SALAM =
  /^\s*(?:a+s+a?l+a+m\w*|sa?l+a+m\w*|a\.?o\.?a\b\.?|w\w*[\s.-]*(?:al\w*kum)?[\s-]*[ua]?s+a?l+a+m\w*|السلام\s*علیکم|و\s*علیکم\s*السلام)(?:[\s-]*[ou]?[\s-]*w?al\w*kum\w*)?[\s,.!،۔-]*/iu;
function afterSalam(text: string): string {
  const rest = text.replace(SALAM, "");
  return /\p{L}/u.test(rest) ? rest : text;
}

// The message's language when it shows clearly; undefined for "ok", "L?", "Hii brother" and the like,
// which should be answered in the language of the chat so far.
export function clearLanguage(text: string): Language | undefined {
  const said = afterSalam(text);
  if (/[؀-ۿ]/.test(said)) return "ur";
  const words = said.toLowerCase().match(/[a-z]+/g) ?? [];
  if (isRomanUrdu(said, words)) return "roman_ur";
  // Product words dilute Roman Urdu ("red maroon kurta dikhao"): any Roman Urdu word means it isn't clearly English.
  if (words.some((word) => ROMAN_URDU_WORDS.test(word))) return undefined;
  // Names and addresses ("Ali Raza, House 12 Street 4 Gulberg") aren't English sentences: real English has
  // a couple of its small words ("do you have", "is the").
  const small = words.filter((word) => ENGLISH_WORDS.has(word));
  return small.length >= 2 && small.some((word) => !ALSO_URDU.has(word)) ? "en" : undefined;
}

// Too little for clearLanguage, and yet no English: "Order note le li hai, team isay jald process karay gi."
const URDU_GRAMMAR = /(?<![a-z])(?:hai|hain|hoon|hun|aap|mein|nahi|nhi|kar|karo|karein|karen|kare|karay|karey|dein|dain|raha|rahi|rahe|tha|thi|thay|gaya|gayi|gaye|liya|diya|li|gi|ga|ge|isay|usay|isko|usko|yeh|ye|woh|kya|abhi|aur|lekin|ka|ki|ke|ko|se)(?![a-z])/gi;
export const hasRomanUrdu = (text: string): boolean => (text.match(URDU_GRAMMAR)?.length ?? 0) > 1;

// Both at once ("do you have koi black hoodie"): a reply may mix them the same way.
export function mixesLanguages(text: string): boolean {
  const words = afterSalam(text).toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((word) => ROMAN_URDU_WORDS.test(word)) && words.filter((word) => ENGLISH_WORDS.has(word) && !ALSO_URDU.has(word)).length >= 2;
}

const ENGLISH_WORDS = new Set(
  "a an the is are was were be do does did have has had can could will would should i you we they he she it my your our me us this that these those what which who when where why how please want need like any some there here of in on for with and or but not no yes to from at by about".split(" "),
);

// English small words that Roman Urdu has or uses as well: "is me", "bhej do", "ye to", "please bata dein".
const ALSO_URDU = new Set("is me he do to no in us please".split(" "));

// Who a search was for (catalog/words.ts), as the reply names them: "ladies shirt".
const FOR_WHOM: Record<string, string | undefined> = { women: "ladies", kids: "kids", men: "mens", girl: "girls", girls: "girls", boy: "boys", boys: "boys" };

// \b doesn't work after Urdu letters, so the end is an explicit "not a letter or digit".
const GREETING = /^(?:hi+|hello+|hey+|helo|hy|salam|salaam|slam|assalam|asalam|aoa|a\.o\.a|السلام|good\s*(?:morning|evening|afternoon))(?![\p{L}\p{N}])/iu;
const SMALL_TALK = /\b(how are you|kaise ho|kese ho|kya haal|kia haal|hal chal)\b|کیسے ہیں/i;
const ACKNOWLEDGES = /\b(thanks|thank you|shukriya|shukria|jazakallah|ok|okay|okk|theek|thik|achh?a|done)\b|شکریہ|ٹھیک|اچھا/i;
const WHO_ARE_YOU = /\b(who are you|who r u|are you (?:a )?(?:bot|robot|human|real)|is this a bot|kon ho|kaun ho|aap kon|ap kon|bot ho|robot)\b(?!\s+s[aie]\b)|کون ہیں|کون ہو/i;
const BROWSE =
  /\b(?:suggest\w*|recommend\w*|something\s+(?:nice|good|new|warm)|kya available|kia available|what do you have|what you have|collection|new arrivals?|naya|nayi|kya kya|what's available|whats available|show me|catalog|catalogue|kya hai aap ke paas|kya mil|(?:kuch|koi|achh?[aei]|kap[rd]\w*|cheez\w*|items?|variety|stock|maal)\s+(?:\S+\s+){0,3}(?:dikha|dekha)\w*|kap[rd]\w*\s+(?:\S+\s+){0,2}(?:hain?|chah\w*))\b|(?:کچھ|کوئی|کپڑ\S*|چیز\S*|مال)\s+(?:\S+\s+){0,3}دکھا|کیا\s*کیا\s*(?:ہے|ہیں)/iu;
// "Website ka link bhej do", "do you have a site?", "catalog link": the website, when its address is known.
const WEBSITE = /\b(?:website|web\s*site|site|link|links|catalog|catalogue|online\s+(?:store|shop)|web\s*page)\b|ویب\s*سائٹ|لنک|کیٹلاگ/iu;
// "Kuch acha sa dikhao", "what do you have?": they want to be shown something, and say no more.
export const asksForAnything = (text: string): boolean => BROWSE.test(text);
// "Assalam o alaikum", "hi, kaise hain?", and nothing else yet.
const ONLY_GREETS = only(
  String.raw`hi+|hello+|hey+|helo|hy|(?:as+)?ala+m|as+alam\w*|sa?laa?m|wa?|o|u|wale?ikum|ale?ikum|alaikum|alikum|a\.?o\.?a|good|morning|evening|afternoon|dear|bhai|bhaijan|brother|bro|sir|madam|ji|jee|how|are|you|kaise|kese|kaisay|ho|hain|hai|hein|ha+l|chal|kya|kia|aap|ap|theek|thik|thak|السلام|وعلیکم|علیکم|سلام|بھائی|جی|کیسے|ہیں|ہے|آپ|کیا|حال`,
);
export const onlyGreets = (text: string): boolean => (GREETING.test(text.trim()) || SMALL_TALK.test(text)) && ONLY_GREETS.test(text);

// "Order kaise karna hai?", "how do I order?": the website's order button is the answer, not a sale for the team yet.
const ORDERING = String.raw`(?:order|buy|khareed\w*|mangwa\w*)`;
const HOW = String.raw`(?:how\s+(?:do|can|to|should)|kaise|kese|kaisay|kesy|kis\s+tarah)`;
const HOW_TO_ORDER = new RegExp(
  String.raw`\b${HOW}\b[^.?!\n]{0,20}\b${ORDERING}\b|\b${ORDERING}\b[^.?!\n]{0,20}\b${HOW}\b|آرڈر\s*(?:کیسے|کس\s*طرح)|(?:کیسے|کس\s*طرح)\s*آرڈر`,
  "iu",
);
// "Kya main order kar sakta hoon?", "can I order this?", where the bot takes the order itself.
const CAN_ORDER = /\b(?:order|buy|khareed\w*|mangwa\w*)\s+(?:(?:kar|kr)\s+)?(?:sakt\w*|ho\s+(?:sakt\w*|jaye?\s*g[aie]|jata))\b|\bcan\s+(?:i|we)\s+(?:place\s+an?\s+)?(?:order|buy)\b|آرڈر\s*(?:کر|ہو)\s*سکت\S*/iu;
// Said of an order there is already.
export const PLACED_ALREADY = /\b(?:cancel\w*|change|badal\w*|wapas|wapis|return|exchange|track\w*|status|check)\b|کینسل|واپس|ٹریک/iu;

export function asksHowToOrder(text: string, here = false): boolean {
  return (HOW_TO_ORDER.test(text) || (here && (CAN_ORDER.test(text) || asksForAccounts(text)))) && !PLACED_ALREADY.test(text);
}

// What a piece's size goes by; "size" when by no measurement (shoes).
export type SizeAskedBy = "chest" | "waist" | "age" | "size";

export type FallbackInput = {
  text: string;
  language: Language;
  firstContact: boolean;
  hasPhoto: boolean;
  // The photo is a picture of moments of their video.
  fromVideo?: boolean;
  // The team is being called in; the reply says so.
  wantsHuman: boolean;
  // Why, when they didn't simply ask for a person: they want to buy (only the team takes orders) or ask about an order
  // they placed (the bot can't see orders),
  // or about something the owner hasn't filled in (delivery, returns…).
  // or something about a piece that nobody recorded (its fabric, its colours), or want its picture, which isn't there yet.
  // Or they sent a picture, and nobody can tell which piece it shows.
  teamTopic?: "order" | "order_status" | "shop_info" | "piece" | "photo" | "picture";
  // The owner's own words on what they asked about the shop (shop-topics.ts).
  shopAnswers?: string[];
  handoffAlreadyPending: boolean;
  // "Nahi, rehne dein", with no piece in sight that they could mean.
  letsGo?: boolean;
  // They sent something else that didn't open, and the reply says so right after this: with nothing here to answer, it
  // says only that.
  unopened?: boolean;
  // All they wrote is their exact chest, for an order the team has already.
  chestNoted?: boolean;
  // An order that waits for a size (fit.ts): ask for it, and `which` of several they want.
  sizeFirst?: { refs: string[]; by: SizeAskedBy; which?: boolean };
  // Asked for it already, they asked something else first: it is asked again below the answer.
  sizeAgain?: SizeAskedBy;
  // The bot takes orders in the chat itself (orders/desk.ts).
  takesOrders?: boolean;
  // What the order they have open still needs.
  orderWaits?: string;
  // They want a piece in a size it doesn't have: they hear which sizes it has instead.
  lacking?: { ref: string; size: string };
  // Uppers whose size question goes out along with their cards: the customer's size isn't known yet.
  askFit?: (product: CatalogItem) => boolean;
  status: ShopStatus;
  filters: SearchFilters;
  search: SearchResult | null;
  overview: CatalogOverview;
  refs: ProductRefs;
  // Ref of the product under discussion (the one last shown), if any.
  focusRef?: string;
  // What they ask about the pieces they were just shown or replied to (follow-ups.ts), with what the search found for it.
  // "one_colour": the design comes in no other colour.
  followUp?: { kind: FollowUp | "one_colour"; refs: string[] };
  // The colour asked for isn't recorded for any of the matches: the team checks it.
  colourToCheck?: string;
  // What has to be said before these pieces are shown: of what they asked for, they don't have it all.
  lacks?: (refs: readonly string[]) => string | undefined;
  // Nothing of the kind comes in the age of the child it's for.
  noneForAge?: number;
  // They ask for pictures of the matches, which have none yet: once they pick one, the team sends it.
  photosToCome?: boolean;
  // The pieces just shown that a bare size ("L", "32") is about, with what that size is called on each ("M" for a 32
  // inch waist).
  sized?: { ref: string; label: string }[];
  // A clear best match by meaning for words the keyword search didn't know.
  similarRef?: string;
  // A product whose photo is a near-identical match for the customer's photo (nobody checked it by eye).
  photoRef?: string;
  // Products the message names by their code (often the website's "Chat on WhatsApp" text): exactly these.
  codedRefs?: string[];
  // The cards just sent, when the customer asks to see them again ("yehi dikha do").
  againRefs?: string[];
  // None of those cards reached the customer (sending failed): they're new to them, so never "again".
  againMissed?: boolean;
  // The pieces the last reply's suggestion list named, when the customer asks to see them ("inki pics bhejo").
  suggestedRefs?: string[];
  // Products the customer asked for themselves (code, name, their photo, the piece under discussion): the only ones
  // shown while sold out, and then the reply says so. Any other sold-out piece is never offered.
  askedFor?: ReadonlySet<string>;
  // The catalog website's address is known: the reply may link it with {{catalog}} and {{order}} tags.
  website?: boolean;
  // The customer has been waiting a long time (the bot was offline when they wrote).
  late?: boolean;
};

type Lines = Record<Language, string>;
const pick = (lines: Lines, language: Language) => lines[language];

export function lateApology(language: Language): string {
  return pick({ en: "Sorry for the late reply!", roman_ur: "Maazrat, jawab mein der ho gayi.", ur: "معذرت، جواب میں دیر ہو گئی۔" }, language);
}

export function disclosure(language: Language): string {
  return pick(
    {
      en: "(I'm the shop's automated assistant — type \"human\" anytime to reach a person.)",
      roman_ur: "(Main shop ka automated assistant hoon — kisi insaan se baat karni ho to \"human\" likh dein.)",
      ur: "(میں دکان کا خودکار اسسٹنٹ ہوں — کسی انسان سے بات کرنی ہو تو \"انسان\" لکھ دیں۔)",
    },
    language,
  );
}

// "tomorrow at 11am" → "kal 11am", for Roman Urdu replies.
export function romanNextOpen(status: ShopStatus): string | undefined {
  return status.nextOpenLabel?.replace("today at", "aaj").replace("tomorrow at", "kal").replace("next working day at", "agle working din");
}

// A buyer or a question about a placed order, without the AI: the team confirms the order, or checks it, in this chat.
// Above a list of pieces with their links, each opening with the customer's size picked.
export function openYours(language: Language): string {
  return pick(
    { en: "Open the one you like to order it in your size:", roman_ur: "Jo pasand aaye us ka link khol kar apne size mein order kar dein:", ur: "جو پسند آئے اس کا لنک کھول کر اپنے سائز میں آرڈر کر دیں:" },
    language,
  );
}

export function teamTopicLine(topic: NonNullable<FallbackInput["teamTopic"]>, language: Language, status: ShopStatus): string {
  const hours = status.hoursLabel;
  if (topic === "order") {
    return status.open
      ? pick(
          {
            en: "Sure — I've told our team, they'll confirm your order with you here in this chat shortly.",
            roman_ur: "Ji zaroor — maine team ko bata diya hai, wo jald isi chat mein aap se order confirm kar lenge.",
            ur: "جی ضرور — میں نے ٹیم کو بتا دیا ہے، وہ جلد اسی چیٹ میں آپ سے آرڈر کنفرم کر لیں گے۔",
          },
          language,
        )
      : pick(
          {
            en: `I've told our team. The shop is closed right now (${hours}), so they'll confirm your order with you here in this chat ${status.nextOpenLabel}.`,
            roman_ur: `Maine team ko bata diya hai. Shop abhi band hai (timing ${hours}), wo ${romanNextOpen(status)} ke baad isi chat mein aap se order confirm kar lenge.`,
            ur: `میں نے ٹیم کو بتا دیا ہے۔ دکان ابھی بند ہے (اوقات ${hours})، وہ کھلنے کے بعد اسی چیٹ میں آپ سے آرڈر کنفرم کر لیں گے۔`,
          },
          language,
        );
  }
  if (topic === "shop_info") {
    return status.open
      ? pick(
          {
            en: "I don't have that detail, so I've asked our team. They'll confirm it here in this chat shortly.",
            roman_ur: "Ye detail mere paas nahi hai, is liye team ko bata diya hai. Wo jald isi chat mein confirm kar denge.",
            ur: "یہ تفصیل میرے پاس نہیں ہے، اس لیے ٹیم کو بتا دیا ہے۔ وہ جلد اسی چیٹ میں کنفرم کر دیں گے۔",
          },
          language,
        )
      : pick(
          {
            en: `I don't have that detail, but I've asked our team. The shop is closed right now (${hours}), so they'll confirm it here in this chat ${status.nextOpenLabel}.`,
            roman_ur: `Ye detail mere paas nahi hai, lekin team ko bata diya hai. Shop abhi band hai (timing ${hours}), wo ${romanNextOpen(status)} ke baad isi chat mein confirm kar denge.`,
            ur: `یہ تفصیل میرے پاس نہیں ہے، لیکن ٹیم کو بتا دیا ہے۔ دکان ابھی بند ہے (اوقات ${hours})، وہ کھلنے کے بعد اسی چیٹ میں کنفرم کر دیں گے۔`,
          },
          language,
        );
  }
  if (topic === "piece") {
    return status.open
      ? pick(
          {
            en: "Our team can tell you that for sure, so I've asked them. They'll reply here in this chat shortly.",
            roman_ur: "Ye team hi sahi bata sakti hai, maine unhein bata diya hai. Wo jald isi chat mein jawab denge.",
            ur: "یہ ٹیم ہی صحیح بتا سکتی ہے، میں نے انہیں بتا دیا ہے۔ وہ جلد اسی چیٹ میں جواب دیں گے۔",
          },
          language,
        )
      : pick(
          {
            en: `Our team can tell you that for sure, so I've asked them. The shop is closed right now (${hours}), so they'll reply here in this chat ${status.nextOpenLabel}.`,
            roman_ur: `Ye team hi sahi bata sakti hai, maine unhein bata diya hai. Shop abhi band hai (timing ${hours}), wo ${romanNextOpen(status)} ke baad isi chat mein jawab denge.`,
            ur: `یہ ٹیم ہی صحیح بتا سکتی ہے، میں نے انہیں بتا دیا ہے۔ دکان ابھی بند ہے (اوقات ${hours})، وہ کھلنے کے بعد اسی چیٹ میں جواب دیں گے۔`,
          },
          language,
        );
  }
  if (topic === "picture") {
    return status.open
      ? pick(
          {
            en: "I've asked our team which piece it is. They'll tell you here in this chat shortly, with its price and sizes.",
            roman_ur: "Maine team se pooch liya hai ke ye kaunsa piece hai. Wo jald isi chat mein qeemat aur sizes ke saath bata denge.",
            ur: "میں نے ٹیم سے پوچھ لیا ہے کہ یہ کون سی چیز ہے۔ وہ جلد اسی چیٹ میں قیمت اور سائز کے ساتھ بتا دیں گے۔",
          },
          language,
        )
      : pick(
          {
            en: `I've asked our team which piece it is. The shop is closed right now (${hours}), so they'll tell you here in this chat ${status.nextOpenLabel}, with its price and sizes.`,
            roman_ur: `Maine team se pooch liya hai ke ye kaunsa piece hai. Shop abhi band hai (timing ${hours}), wo ${romanNextOpen(status)} ke baad isi chat mein qeemat aur sizes ke saath bata denge.`,
            ur: `میں نے ٹیم سے پوچھ لیا ہے کہ یہ کون سی چیز ہے۔ دکان ابھی بند ہے (اوقات ${hours})، وہ کھلنے کے بعد اسی چیٹ میں قیمت اور سائز کے ساتھ بتا دیں گے۔`,
          },
          language,
        );
  }
  if (topic === "photo") {
    return status.open
      ? pick(
          {
            en: "I don't have a photo yet, so I've asked our team. They'll send it here in this chat shortly.",
            roman_ur: "Photo abhi mere paas nahi hai, maine team ko bata diya hai. Wo jald isi chat mein bhej denge.",
            ur: "تصویر ابھی میرے پاس نہیں ہے، میں نے ٹیم کو بتا دیا ہے۔ وہ جلد اسی چیٹ میں بھیج دیں گے۔",
          },
          language,
        )
      : pick(
          {
            en: `I don't have a photo yet, so I've asked our team. The shop is closed right now (${hours}), so they'll send it here in this chat ${status.nextOpenLabel}.`,
            roman_ur: `Photo abhi mere paas nahi hai, maine team ko bata diya hai. Shop abhi band hai (timing ${hours}), wo ${romanNextOpen(status)} ke baad isi chat mein bhej denge.`,
            ur: `تصویر ابھی میرے پاس نہیں ہے، میں نے ٹیم کو بتا دیا ہے۔ دکان ابھی بند ہے (اوقات ${hours})، وہ کھلنے کے بعد اسی چیٹ میں بھیج دیں گے۔`,
          },
          language,
        );
  }
  return status.open
    ? pick(
        {
          en: "I can't see orders myself, so I've asked our team — they'll check and reply here in this chat shortly.",
          roman_ur: "Main orders khud nahi dekh sakta, is liye team ko bata diya hai — wo check karke jald isi chat mein batayenge.",
          ur: "میں خود آرڈر نہیں دیکھ سکتا، اس لیے ٹیم کو بتا دیا ہے — وہ چیک کر کے جلد اسی چیٹ میں بتائیں گے۔",
        },
        language,
      )
    : pick(
        {
          en: `I can't see orders myself, but I've asked our team. The shop is closed right now (${hours}), so they'll check and reply here in this chat ${status.nextOpenLabel}.`,
          roman_ur: `Main orders khud nahi dekh sakta, lekin team ko bata diya hai. Shop abhi band hai (timing ${hours}), wo ${romanNextOpen(status)} ke baad check karke isi chat mein batayenge.`,
          ur: `میں خود آرڈر نہیں دیکھ سکتا، لیکن ٹیم کو بتا دیا ہے۔ دکان ابھی بند ہے (اوقات ${hours})، وہ کھلنے کے بعد چیک کر کے اسی چیٹ میں بتائیں گے۔`,
        },
        language,
      );
}

// The team was asked before they sent this picture.
export function pictureTooLine(language: Language, fromVideo = false): string {
  return pick(
    {
      en: `Our team will look at this ${fromVideo ? "video" : "picture"} too and tell you here in this chat.`,
      roman_ur: `Hamari team ye ${fromVideo ? "video" : "picture"} bhi dekh legi aur isi chat mein bata degi.`,
      ur: `ہماری ٹیم یہ ${fromVideo ? "ویڈیو" : "تصویر"} بھی دیکھ لے گی اور اسی چیٹ میں بتا دے گی۔`,
    },
    language,
  );
}

function handoffLine(input: FallbackInput): string {
  const { language, status } = input;
  if (input.handoffAlreadyPending && input.teamTopic === "picture") return pictureTooLine(language, input.fromVideo);
  if (input.handoffAlreadyPending) {
    return pick(
      {
        en: "Our team already has your request and will reply here soon. Meanwhile I'm happy to help.",
        roman_ur: "Hamari team ko aap ka message mil chuka hai, wo jald yahin reply karenge. Tab tak main madad kar sakta hoon.",
        ur: "ہماری ٹیم کو آپ کا پیغام مل چکا ہے، وہ جلد یہیں جواب دیں گے۔ تب تک میں مدد کر سکتا ہوں۔",
      },
      language,
    );
  }
  if (input.teamTopic) return teamTopicLine(input.teamTopic, language, status);
  if (!status.open) {
    return pick(
      {
        en: `I've let our team know. The shop is closed right now (${status.hoursLabel}), so they'll get back to you ${status.nextOpenLabel}.`,
        roman_ur: `Maine team ko bata diya hai. Shop abhi band hai (timing ${status.hoursLabel}), wo ${romanNextOpen(status)} ke baad aap se rabta karenge.`,
        ur: `میں نے ٹیم کو بتا دیا ہے۔ دکان ابھی بند ہے (اوقات ${status.hoursLabel})، وہ کھلنے کے بعد آپ سے رابطہ کریں گے۔`,
      },
      language,
    );
  }
  return pick(
    {
      en: "Sure — I've told our team, someone will get back to you here shortly.",
      roman_ur: "Ji zaroor — maine team ko bata diya hai, koi jald yahin aap se baat karega.",
      ur: "جی ضرور — میں نے ٹیم کو بتا دیا ہے، کوئی جلد یہیں آپ سے بات کرے گا۔",
    },
    language,
  );
}

function categoriesLine(overview: CatalogOverview): string {
  return overview.categories.slice(0, 5).map((entry) => entry.name).join(", ");
}

function cardsFrom(items: readonly CatalogItem[], refs: ProductRefs): string[] {
  return items.slice(0, 3).map((item) => refFor(refs, item));
}

const isSoldOut = (product: CatalogItem | undefined) => Boolean(product) && !isInStock(product!);

// "{{product:P1}} abhi stock mein nahi hai.": the asked-for pieces that are sold out (their cards say so too).
function soldOutNote(refs: readonly string[], language: Language): string {
  const names = refs.map((ref) => `{{product:${ref}}}`);
  const list = (and: string) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}` : names[0]);
  const many = names.length > 1;
  return pick(
    {
      en: `${list("and")} ${many ? "are" : "is"} sold out right now.`,
      roman_ur: `${list("aur")} abhi stock mein nahi ${many ? "hain" : "hai"}.`,
      ur: `${list("اور")} ابھی اسٹاک میں نہیں ${many ? "ہیں" : "ہے"}۔`,
    },
    language,
  );
}

export function fallbackDraft(input: FallbackInput): DraftReply {
  const { language, overview, search } = input;
  if (input.chestNoted) return { language, messages: [pick({ en: "Thanks, noted 👍", roman_ur: "Shukriya, note kar liya 👍", ur: "شکریہ، نوٹ کر لیا 👍" }, language)], showProducts: [] };
  const messages: string[] = [];
  let showProducts: string[] = [];
  const categories = categoriesLine(overview);
  // A sold-out piece is offered only when the customer asked for that very piece; never in results or as a guess.
  const isAskedFor = (product: CatalogItem) => Boolean(input.askedFor?.has(product.id));
  const offerable = (product: CatalogItem | undefined) => !isSoldOut(product) || isAskedFor(product!);
  const soldOutRefs = (refs: readonly string[]) => refs.filter((ref) => isSoldOut(input.refs.byRef.get(ref)));
  const sizeNotes = (refs: readonly string[], size: string) => refs.map((ref) => `{{product:${ref}}}: {{size:${ref}:${size}}}`).join("\n");
  const offered = (search?.matches ?? []).map((hit) => hit.product).filter(offerable);
  // The piece they named goes first, so it still gets one of the three cards.
  const matches = [...offered.filter(isAskedFor), ...offered.filter((product) => !isAskedFor(product))];
  const suggested = (input.suggestedRefs ?? []).filter((ref) => offerable(input.refs.byRef.get(ref)));

  const fitQuestion = pick(
    {
      en: "Which size do you wear? If you're not sure, tell me your chest in inches.",
      roman_ur: "Aap kaunsa size pehente hain? Pata na ho to apna chest inches mein bata dein.",
      ur: "آپ کون سا سائز پہنتے ہیں؟ پتہ نہ ہو تو اپنا سینہ انچ میں بتا دیں۔",
    },
    language,
  );
  // For what goes by the waist, and for what goes by no measurement (shoes).
  const waistQuestion = pick(
    { en: "What's your waist in inches, or which size do you wear?", roman_ur: "Aap ki waist kitne inches hai, ya aap kaunsa size pehente hain?", ur: "آپ کی کمر کتنے انچ ہے، یا آپ کون سا سائز پہنتے ہیں؟" },
    language,
  );
  const somethingElse = pick({ en: "What else can I show you?", roman_ur: "Kuch aur dikhaun?", ur: "کچھ اور دکھاؤں؟" }, language);
  const ownSize = pick({ en: "Which size do you wear?", roman_ur: "Aap kaunsa size pehente hain?", ur: "آپ کون سا سائز پہنتے ہیں؟" }, language);
  // Children's sizes go by age.
  const pieces = (shown: readonly string[]) => shown.flatMap((ref) => input.refs.byRef.get(ref) ?? []);
  const isForKids = (product: CatalogItem) => traitsOf(product).age === "kids";
  const kidsUnsized = (shown: readonly string[]) => pieces(shown).length > 0 && pieces(shown).every((product) => isForKids(product) && hasUnknownSizes(product));
  const sizeOrAge = pick({ en: "Which size, or what age is it for?", roman_ur: "Kaunsa size chahiye, ya bachay ki age kya hai?", ur: "کون سا سائز چاہیے، یا بچے کی عمر کیا ہے؟" }, language);
  const askBy = (by: SizeAskedBy) => ({ chest: fitQuestion, waist: waistQuestion, age: sizeOrAge, size: ownSize })[by];
  const sizeQuestion = (shown: readonly string[]) =>
    kidsUnsized(shown)
      ? pick({ en: "What age is it for?", roman_ur: "Bachay ki age kya hai?", ur: "بچے کی عمر کیا ہے؟" }, language)
      : (askFit(shown) ??
        pick({ en: "Which size do you need?", roman_ur: "Kaunsa size chahiye?", ur: "کون سا سائز چاہیے؟" }, language));
  // Where the website is known, ordering is a tap away there.
  const orderable = (ref: string | undefined) => (input.website && ref && isInStock(input.refs.byRef.get(ref)!) ? ref : undefined);
  // The size question for these pieces, while it's open.
  const askFit = (shown: readonly string[]): string | undefined => {
    if (!shown.some((ref) => input.askFit?.(input.refs.byRef.get(ref)!))) return undefined;
    if (!pieces(shown).some(isForKids)) return fitQuestion;
    return shown.length === 1
      ? sizeOrAge
      : pick({ en: "Which one do you like? Tell me the size or the child's age too.", roman_ur: "Kaunsa pasand aya? Size ya bachay ki age bhi bata dein.", ur: "کون سا پسند آیا؟ سائز یا بچے کی عمر بھی بتا دیں۔" }, language);
  };
  // Trousers in letters, asked by the waist: "32 inch waist ke hisaab se size M banta hai."
  const asLetter = (label: string) => {
    const waist = input.filters.size;
    if (!waist || !/^\d+$/.test(waist) || label === waist) return [];
    return [pick({ en: `A ${waist} inch waist takes size ${label}.`, roman_ur: `${waist} inch waist ke hisaab se size ${label} banta hai.`, ur: `${waist} انچ کمر کے حساب سے سائز ${label} بنتا ہے۔` }, language)];
  };
  // Prices come with the pieces: the ones they ask about, also when the message asks more ("price aur delivery?").
  const showPrice = () => {
    if (input.followUp?.kind !== "price") return;
    showProducts = input.followUp.refs.slice(0, 3);
    messages.push(pick({ en: "Here's the price 👇", roman_ur: "Ji, qeemat ye hai 👇", ur: "جی، قیمت یہ ہے 👇" }, language));
  };
  // Where a single size is left there is nothing to pick: "Ye size chahiye ho to yahan se order kar dein".
  const onlySize = (ref: string): string | undefined => {
    const [size, another] = inStockSizes(input.refs.byRef.get(ref)!);
    if (!size || another) return undefined;
    return orderable(ref)
      ? pick({ en: `If that size fits you, order it here: {{order:${ref}:${size}}}`, roman_ur: `Ye size chahiye ho to yahan se order kar dein: {{order:${ref}:${size}}}`, ur: `یہ سائز چاہیے ہو تو یہاں سے آرڈر کر دیں: {{order:${ref}:${size}}}` }, language)
      : pick({ en: "Would that size fit you?", roman_ur: "Ye size chahiye ho to bata dein.", ur: "یہ سائز چاہیے ہو تو بتا دیں۔" }, language);
  };
  // "M size abhi khatam hai, lekin S aur L size available hain", and the page to pick one of those.
  const otherSizes = (ref: string, size: string): string[] => [
    ...asLetter(size),
    pick({ en: `{{size:${ref}:${size}}}, but it's {{sizes:${ref}}}.`, roman_ur: `{{size:${ref}:${size}}}, lekin {{sizes:${ref}}}.`, ur: `{{size:${ref}:${size}}}، لیکن {{sizes:${ref}}}۔` }, language),
    onlySize(ref) ?? (orderable(ref)
      ? pick(
          {
            en: `If one of those fits you, pick it and order here: {{order:${ref}}}`,
            roman_ur: `Inmein se koi size chahiye ho to yahan chun kar order kar dein: {{order:${ref}}}`,
            ur: `ان میں سے کوئی سائز چاہیے ہو تو یہاں چن کر آرڈر کر دیں: {{order:${ref}}}`,
          },
          language,
        )
      : pick({ en: "Would one of those fit you?", roman_ur: "Inmein se koi size chahiye ho to bata dein.", ur: "ان میں سے کوئی سائز چاہیے ہو تو بتا دیں۔" }, language)),
  ];

  if (input.sizeFirst) {
    const { refs, by, which } = input.sizeFirst;
    const ref = refs.length === 1 ? refs[0] : undefined;
    messages.push(
      which
        ? pick(
            {
              en: "Sure! Which one would you like, and which size do you wear? If you're not sure, tell me your chest in inches.",
              roman_ur: "Ji zaroor! Kaunsi wali chahiye, aur aap kaunsa size pehente hain? Pata na ho to apna chest inches mein bata dein.",
              ur: "جی ضرور! کون سی والی چاہیے، اور آپ کون سا سائز پہنتے ہیں؟ پتہ نہ ہو تو اپنا سینہ انچ میں بتا دیں۔",
            },
            language,
          )
        : by === "age" && ref
          ? `${pick({ en: "Sure!", roman_ur: "Ji zaroor!", ur: "جی ضرور!" }, language)} ${sizeOrAge} {{sizes:${ref}}}.`
          : `${pick({ en: "Sure! One thing before the order.", roman_ur: "Ji zaroor! Order se pehle ek baat.", ur: "جی ضرور! آرڈر سے پہلے ایک بات۔" }, language)} ${askBy(by)}`,
    );
    if (orderable(ref)) {
      messages.push(
        pick(
          {
            en: `Or pick your size here and send the order in one tap: {{order:${ref}}}`,
            roman_ur: `Ya yahan apna size chun kar order bhej dein: {{order:${ref}}}`,
            ur: `یا یہاں اپنا سائز چن کر آرڈر بھیج دیں: {{order:${ref}}}`,
          },
          language,
        ),
      );
    }
  } else if (input.lacking && !input.wantsHuman) {
    messages.push(...otherSizes(input.lacking.ref, input.lacking.size));
  } else if (input.wantsHuman) {
    // "Aap kon ho? Call pe baat karni hai": never left to think a person wrote this.
    const iAm = WHO_ARE_YOU.test(input.text) ? [pick({ en: "I'm the shop's automated assistant.", roman_ur: "Main shop ka automated assistant hoon.", ur: "میں دکان کا خودکار اسسٹنٹ ہوں۔" }, language)] : [];
    if (input.lacking) messages.push(...otherSizes(input.lacking.ref, input.lacking.size).slice(0, -1));
    if (input.teamTopic === "shop_info" || input.teamTopic === "piece" || input.teamTopic === "photo") showPrice();
    if (input.shopAnswers?.length) messages.push(input.shopAnswers.join("\n\n"));
    // "Levi's 511 original hai?", "ye maroon hoodie hai?" under a picture: the pieces, and the team for the rest.
    if ((input.teamTopic === "piece" || input.teamTopic === "picture") && !input.followUp) {
      showProducts = cardsFrom(matches, input.refs);
      // Which piece a picture shows is still open: a "ji" would say it's this one.
      if (showProducts.length) messages.push(input.teamTopic === "picture" ? CLOSEST_LINE[language] : pick({ en: "Here's what we have 👇", roman_ur: "Ji, ye dekhein 👇", ur: "جی، یہ دیکھیں 👇" }, language));
    }
    const thanks = input.teamTopic === "picture" && !messages.length ? [pick(input.fromVideo ? { en: "Thanks for the video!", roman_ur: "Video ka shukriya!", ur: "ویڈیو کا شکریہ!" } : { en: "Thanks for the photo!", roman_ur: "Photo ka shukriya!", ur: "تصویر کا شکریہ!" }, language)] : [];
    messages.push([...iAm, ...thanks, handoffLine(input)].join(" "));
  } else if (WHO_ARE_YOU.test(input.text)) {
    messages.push(
      pick(
        {
          en: "I'm the shop's assistant (automated) — I can show you what's in stock, prices and sizes. What are you looking for?",
          roman_ur: "Main shop ka assistant hoon (automated) — stock, qeemat aur sizes bata sakta hoon. Aap kya dhoond rahe hain?",
          ur: "میں دکان کا اسسٹنٹ ہوں (خودکار) — اسٹاک، قیمت اور سائز بتا سکتا ہوں۔ آپ کیا ڈھونڈ رہے ہیں؟",
        },
        language,
      ),
    );
  } else if ((input.website || input.takesOrders) && asksHowToOrder(input.text, input.takesOrders)) {
    if (input.shopAnswers?.length) messages.push(input.shopAnswers.join("\n\n"));
    const ref = orderable(input.codedRefs?.[0] ?? input.focusRef);
    const onWebsite =
      ref
        ? pick(
            {
              en: `Easy: pick your size here and tap "Order on WhatsApp", it comes straight to this chat: {{order:${ref}}}`,
              roman_ur: `Bohat aasan hai: yahan apna size chun kar "Order on WhatsApp" dabayein, order isi chat mein aa jayega: {{order:${ref}}}`,
              ur: `بہت آسان ہے: یہاں اپنا سائز چن کر "Order on WhatsApp" دبائیں، آرڈر اسی چیٹ میں آ جائے گا: {{order:${ref}}}`,
            },
            language,
          )
        : pick(
            {
              en: 'Easy: open the piece you like, pick your size and tap "Order on WhatsApp", it comes straight to this chat: {{catalog}}',
              roman_ur: 'Bohat aasan hai: jo pasand aaye us ka page kholein, size chunein aur "Order on WhatsApp" dabayein, order isi chat mein aa jayega: {{catalog}}',
              ur: 'بہت آسان ہے: جو پسند آئے اس کا صفحہ کھولیں، سائز چنیں اور "Order on WhatsApp" دبائیں، آرڈر اسی چیٹ میں آ جائے گا: {{catalog}}',
            },
            language,
          );
    const here = input.website
      ? pick(
          {
            en: "Or just tell me here which piece and size you want, and the order is made in this chat.",
            roman_ur: "Ya yahin bata dein ke kaunsa piece aur size chahiye, order isi chat mein ho jayega.",
            ur: "یا یہیں بتا دیں کہ کون سا پیس اور سائز چاہیے، آرڈر اسی چیٹ میں ہو جائے گا۔",
          },
          language,
        )
      : pick(
          {
            en: "Easy: tell me here which piece and size you want, and the order is made in this chat.",
            roman_ur: "Bohat aasan hai: yahin bata dein ke kaunsa piece aur size chahiye, order isi chat mein ho jayega.",
            ur: "بہت آسان ہے: یہیں بتا دیں کہ کون سا پیس اور سائز چاہیے، آرڈر اسی چیٹ میں ہو جائے گا۔",
          },
          language,
        );
    const payment = pick(
      {
        en: "After your address you get the total and our payment account right here.",
        roman_ur: "Address ke baad total aur payment ka account bhi yahin mil jayega.",
        ur: "پتے کے بعد کل رقم اور ادائیگی کا اکاؤنٹ بھی یہیں مل جائے گا۔",
      },
      language,
    );
    const toTeam = pick(
      {
        en: "Or just write the piece and your size here, and our team gets your order request.",
        roman_ur: "Ya yahin piece aur size likh dein, aap ki order request team ko mil jayegi.",
        ur: "یا یہیں پیس اور سائز لکھ دیں، آپ کی آرڈر ریکویسٹ ٹیم کو مل جائے گی۔",
      },
      language,
    );
    messages.push([input.website && onWebsite, input.takesOrders ? `${here} ${payment}` : toTeam].filter(Boolean).join("\n\n"));
  } else if (input.shopAnswers?.length) {
    showPrice();
    messages.push(input.shopAnswers.join("\n\n"));
    if (!input.sizeAgain) messages.push(pick({ en: "Anything else I can help with?", roman_ur: "Aur kuch poochna ho to bata dein.", ur: "اور کچھ پوچھنا ہو تو بتا دیں۔" }, language));
  } else if (input.codedRefs?.length) {
    // A code names exactly one piece ("…code HZ101-MAR" from the website's chat button): its card, like any match.
    showProducts = input.codedRefs.slice(0, 3);
    const size = input.filters.size;
    // A sold-out piece gets its card (the customer asked for exactly it) and a plain "sold out", not a size question.
    const soldOut = soldOutRefs(showProducts);
    const inStock = showProducts.filter((ref) => !soldOut.includes(ref));
    messages.push(
      showProducts.length > 1
        ? pick({ en: "Here they are 👇", roman_ur: "Ji, ye dekhein 👇", ur: "جی، یہ دیکھیں 👇" }, language)
        : pick({ en: "Here it is 👇", roman_ur: "Ji, ye raha 👇", ur: "جی، یہ رہا 👇" }, language),
    );
    if (size && inStock.length) messages.push(sizeNotes(inStock, size));
    if (soldOut.length) messages.push(soldOutNote(soldOut, language));
    if (!size && inStock.length) messages.push(sizeQuestion(inStock));
  } else if (input.photoRef) {
    // Asked, never claimed: without the model nobody compared the photos.
    showProducts = [input.photoRef];
    messages.push(pick({ en: "Is it this one? 👇", roman_ur: "Kya ye wala hai? 👇", ur: "کیا یہ والا ہے؟ 👇" }, language));
    if (isSoldOut(input.refs.byRef.get(input.photoRef))) messages.push(soldOutNote([input.photoRef], language));
  } else if (input.focusRef && input.filters.size && !input.filters.category && !input.filters.color) {
    // "M hai is mein?" asks about the product already shown, not the whole catalog.
    const typed = input.filters.size;
    const { ref: focusRef, label } = input.sized?.[0] ?? { ref: input.focusRef, label: typed };
    const focus = input.refs.byRef.get(focusRef);
    const unknown = Boolean(focus && hasUnknownSizes(focus));
    if ((input.sized?.length ?? 0) > 1) {
      messages.push(...asLetter(label));
      // Several pieces were just shown: the size goes for all of them, and they pick.
      const sized = input.sized!.slice(0, 3);
      const checks = sized.some(({ ref }) => hasUnknownSizes(input.refs.byRef.get(ref)!));
      if (input.website) {
        messages.push([openYours(language), ...sized.map(({ ref }) => `• {{product:${ref}}}: {{order:${ref}}}`)].join("\n"));
        if (checks) messages.push(pick({ en: "Our team checks the size before confirming.", roman_ur: "Confirm karne se pehle team aap ka size check kar legi.", ur: "کنفرم کرنے سے پہلے ٹیم آپ کا سائز چیک کر لے گی۔" }, language));
      } else {
        messages.push(sized.map(({ ref, label: size }) => `{{product:${ref}}}: {{size:${ref}:${size}}}`).join("\n"));
        messages.push(pick({ en: "Which one would you like?", roman_ur: "Kaunsa pasand aya? Bata dein.", ur: "کون سا پسند آیا؟ بتا دیں۔" }, language));
      }
    } else if (orderable(focusRef) && !unknown && !hasSizeInStock(focus!, label)) {
      messages.push(...otherSizes(focusRef, label));
    } else {
      messages.push(...asLetter(label), `{{size:${focusRef}:${label}}}.`);
      messages.push(
        orderable(focusRef) && (unknown || hasSizeInStock(focus!, label))
          ? unknown
            ? pick(
                {
                  en: `Send the order from here and our team will check your size: {{order:${focusRef}}}`,
                  roman_ur: `Yahan se order bhej dein, team aap ka size check kar legi: {{order:${focusRef}}}`,
                  ur: `یہاں سے آرڈر بھیج دیں، ٹیم آپ کا سائز چیک کر لے گی: {{order:${focusRef}}}`,
                },
                language,
              )
            : pick(
                {
                  en: `You can order it here: {{order:${focusRef}}}`,
                  roman_ur: `Yahan se order kar dein: {{order:${focusRef}}}`,
                  ur: `یہاں سے آرڈر کر دیں: {{order:${focusRef}}}`,
                },
                language,
              )
          : unknown
            ? // Nobody is told yet; "order" is what the rules hand to the team.
              pick(
              {
                en: "If you'd like it, reply \"order\" and our team will check your size and answer here.",
                roman_ur: "Chahiye ho to \"order\" likh dein, team size check karke yahin batayegi.",
                ur: "چاہیے ہو تو \"آرڈر\" لکھ دیں، ٹیم سائز چیک کر کے یہیں بتائے گی۔",
              },
              language,
            )
          : pick({ en: "Should I check another size or design for you?", roman_ur: "Koi aur size ya design dekhna ho to bata dein.", ur: "کوئی اور سائز یا ڈیزائن دیکھنا ہو تو بتا دیں۔" }, language),
      );
    }
  } else if (input.website && WEBSITE.test(input.text) && !input.followUp) {
    // The website itself, or the category they named on it ("kurta ka link"); even right after cards, it isn't a
    // request to see them again.
    const tag = input.filters.category ? `{{catalog:${input.filters.category}}}` : "{{catalog}}";
    messages.push(pick({ en: `Here's our catalog: ${tag}`, roman_ur: `Ye hamara catalog hai: ${tag}`, ur: `یہ ہمارا کیٹلاگ ہے: ${tag}` }, language));
    messages.push(
      pick(
        {
          en: "Tell me what you like and I'll show it here too.",
          roman_ur: "Jo pasand aaye bata dein, main yahin bhi dikha deta hoon.",
          ur: "جو پسند آئے بتا دیں، میں یہیں بھی دکھا دیتا ہوں۔",
        },
        language,
      ),
    );
  } else if (suggested.length) {
    // "Inki pics bhejo" right after a suggestion list: the pieces it named, which got no card yet (none sold out since).
    showProducts = suggested.slice(0, 3);
    messages.push(pick({ en: "Here they are 👇", roman_ur: "Ji, ye dekhein 👇", ur: "جی، یہ دیکھیں 👇" }, language));
    messages.push(pick({ en: "Which one do you like?", roman_ur: "Koi pasand aye to bata dein.", ur: "کوئی پسند آئے تو بتا دیں۔" }, language));
  } else if (input.againRefs?.length) {
    // "Yehi dikha do": the same cards again, never "they're above" (nor "again" when they never arrived).
    showProducts = input.againRefs.slice(0, 3);
    messages.push(
      input.againMissed
        ? pick({ en: "Here they are 👇", roman_ur: "Ji, ye dekhein 👇", ur: "جی، یہ دیکھیں 👇" }, language)
        : pick({ en: "Sure, here they are again 👇", roman_ur: "Ji zaroor, ye dobara dekhein 👇", ur: "جی ضرور، یہ دوبارہ دیکھیں 👇" }, language),
    );
    messages.push(pick({ en: "Which one do you like?", roman_ur: "Koi pasand aye to bata dein.", ur: "کوئی پسند آئے تو بتا دیں۔" }, language));
  } else if (input.followUp && (input.followUp.kind !== "colours" || !matches.length)) {
    const { kind, refs } = input.followUp;
    const one = refs.length === 1 ? refs[0] : undefined;
    const anyLiked = pick({ en: "Which one do you like?", roman_ur: "Koi pasand aye to bata dein.", ur: "کوئی پسند آئے تو بتا دیں۔" }, language);
    const forSize = (shown: readonly string[]) => askFit(shown) ?? anyLiked;
    if (kind === "no") {
      messages.push(pick({ en: "No problem 😊 What else can I show you?", roman_ur: "Koi baat nahi 😊 Kuch aur dikhaun?", ur: "کوئی بات نہیں 😊 کچھ اور دکھاؤں؟" }, language));
    } else if (kind === "price") {
      showPrice();
      messages.push(forSize(refs));
    } else if (kind === "more" || kind === "cheaper" || kind === "one_colour" || (kind === "outfit" && matches.length)) {
      showProducts = cardsFrom(matches, input.refs);
      if (kind === "one_colour") messages.push(pick({ en: "That design has no other colour right now.", roman_ur: "Is design mein aur colour abhi nahi hai.", ur: "اس ڈیزائن میں اور رنگ ابھی نہیں ہے۔" }, language));
      if (showProducts.length) {
        messages.push(
          kind === "cheaper"
            ? pick({ en: "These cost less 👇", roman_ur: "Ji, ye kam qeemat mein hain 👇", ur: "جی، یہ کم قیمت میں ہیں 👇" }, language)
            : kind === "outfit"
            ? pick({ en: "These go well with it 👇", roman_ur: "Ji, is ke saath ye acha lagega 👇", ur: "جی، اس کے ساتھ یہ اچھا لگے گا 👇" }, language)
            : pick({ en: "Have a look at these too 👇", roman_ur: "Ji, ye bhi dekhein 👇", ur: "جی، یہ بھی دیکھیں 👇" }, language),
          forSize(showProducts),
        );
      } else if (kind !== "one_colour") {
        messages.push(
          kind === "cheaper"
            ? pick({ en: "There's nothing like it for less right now.", roman_ur: "Is se kam qeemat mein abhi aisi cheez nahi hai.", ur: "اس سے کم قیمت میں ابھی ایسی چیز نہیں ہے۔" }, language)
            : pick({ en: "That's all we have like that right now.", roman_ur: "Is tarah ki abhi itni hi hain.", ur: "اس طرح کی ابھی اتنی ہی ہیں۔" }, language),
          input.website
            ? pick({ en: "Everything we have is here: {{catalog}}", roman_ur: "Baaki sab yahan dekh lein: {{catalog}}", ur: "باقی سب یہاں دیکھ لیں: {{catalog}}" }, language)
            : somethingElse,
        );
      }
    } else if (kind === "chart" || (kind === "fit" && askFit(refs))) {
      // The chart itself goes out as the shop wrote it, before this.
      messages.push(fitQuestion);
    } else if (one) {
      messages.push(`{{sizes:${one}}}.`);
      const checks = hasUnknownSizes(input.refs.byRef.get(one)!);
      if (orderable(one))
        messages.push(
          checks && kidsUnsized(refs)
            ? pick(
                {
                  en: `Tell me the child's age, or pick the size here and our team will check it: {{order:${one}}}`,
                  roman_ur: `Bachay ki age bata dein, ya yahan size chun kar bhej dein, team check kar legi: {{order:${one}}}`,
                  ur: `بچے کی عمر بتا دیں، یا یہاں سائز چن کر بھیج دیں، ٹیم چیک کر لے گی: {{order:${one}}}`,
                },
                language,
              )
            : checks
            ? pick({ en: `Send your size from here and our team will check it: {{order:${one}}}`, roman_ur: `Yahan se apna size bhej dein, team check kar legi: {{order:${one}}}`, ur: `یہاں سے اپنا سائز بھیج دیں، ٹیم چیک کر لے گی: {{order:${one}}}` }, language)
            : pick({ en: `Pick your size and order it here: {{order:${one}}}`, roman_ur: `Yahan apna size chun kar order kar dein: {{order:${one}}}`, ur: `یہاں اپنا سائز چن کر آرڈر کر دیں: {{order:${one}}}` }, language),
        );
      else messages.push(isSoldOut(input.refs.byRef.get(one)) ? somethingElse : sizeQuestion(refs));
    } else if (kind === "this" && input.website) {
      messages.push([openYours(language), ...refs.slice(0, 3).map((ref) => `• {{product:${ref}}}: {{order:${ref}}}`)].join("\n"));
    } else {
      messages.push(refs.slice(0, 3).map((ref) => `• {{sizes:${ref}}}`).join("\n"), anyLiked);
    }
  } else if (search && matches.length) {
    // Sold-out matches were left out unless asked for by name; one that was asked for is shown with in-stock pieces
    // next to it (the closest ones when no other piece matched).
    const inStockMatches = matches.filter((product) => !isSoldOut(product));
    const closest = inStockMatches.length ? [] : search.alternatives.map((hit) => hit.product);
    showProducts = cardsFrom([...matches, ...closest], input.refs);
    const soldOut = soldOutRefs(showProducts);
    const inStock = showProducts.filter((ref) => !soldOut.includes(ref));
    // Several kinds asked for at once: each card has its own size, and a kind the shop doesn't have is said first.
    const size = search.kinds ? undefined : input.filters.size;
    const missing = (search.kinds ?? []).filter(({ result }) => !result.matches.length).map(({ asked }) => asked).join(", ");
    const lacks = input.lacks?.(showProducts);
    messages.push(
      lacks && !missing
        ? `${lacks} ${pick({ en: "These are the closest 👇", roman_ur: "Ye dekhein 👇", ur: "یہ دیکھیں 👇" }, language)}`
        : missing
        ? pick({ en: `Sorry, no ${missing} right now, but here's the rest 👇`, roman_ur: `Sorry, ${missing} abhi nahi hai, baaki ye dekhein 👇`, ur: `معذرت، ${missing} ابھی نہیں ہے، باقی یہ دیکھیں 👇` }, language)
        : pick({ en: "Here's what we have 👇", roman_ur: "Ji, ye dekhein 👇", ur: "جی، یہ دیکھیں 👇" }, language),
    );
    if (size && inStock.length) messages.push(sizeNotes(inStock, size));
    if (soldOut.length) messages.push(soldOutNote(soldOut, language));
    messages.push(
      input.photosToCome
        ? pick(
            {
              en: "Their photos aren't here yet: tell me which one you like and our team will send its photo in this chat.",
              roman_ur: "In ki photos abhi nahi hain: jo pasand aaye bata dein, team uski photo isi chat mein bhej degi.",
              ur: "ان کی تصاویر ابھی نہیں ہیں: جو پسند آئے بتا دیں، ٹیم اس کی تصویر اسی چیٹ میں بھیج دے گی۔",
            },
            language,
          )
        : input.colourToCheck
        ? pick(
            {
              en: `Their colours aren't on record here: tell me which one you like and your size, and our team will check it in ${input.colourToCheck}.`,
              roman_ur: `In ke colours yahan likhe nahi hain: jo pasand aaye wo aur apna size bata dein, team ${input.colourToCheck.replace(" or ", " ya ")} check kar ke batayegi.`,
              ur: `ان کے رنگ یہاں لکھے نہیں ہیں: جو پسند آئے وہ اور اپنا سائز بتا دیں، ٹیم ${input.colourToCheck.replace(" or ", " یا ").replaceAll(", ", "، ")} چیک کر کے بتائے گی۔`,
            },
            language,
          )
        : inStock.length
          ? (askFit(inStock) ?? pick({ en: "Which one do you like?", roman_ur: "Koi pasand aye to bata dein.", ur: "کوئی پسند آئے تو بتا دیں۔" }, language))
          : pick({ en: "Should I show you something else?", roman_ur: "Koi aur design dekhna ho to bata dein.", ur: "کوئی اور ڈیزائن دیکھنا ہو تو بتا دیں۔" }, language),
    );
  } else if (input.similarRef && offerable(input.refs.byRef.get(input.similarRef)) && !input.filters.color && !input.filters.category) {
    // A word the vocabulary doesn't know ("burqa", "chadar") that clearly means one of our items (never a sold-out
    // one they didn't ask for).
    showProducts = [input.similarRef];
    messages.push(pick({ en: "This looks like what you mean 👇", roman_ur: "Shayad aap ye dhoond rahe hain 👇", ur: "شاید آپ یہ ڈھونڈ رہے ہیں 👇" }, language));
    messages.push(
      isSoldOut(input.refs.byRef.get(input.similarRef))
        ? soldOutNote([input.similarRef], language)
        : pick({ en: "Is this the one?", roman_ur: "Yehi chahiye?", ur: "یہی چاہیے؟" }, language),
    );
  } else if (search && hasProductIntent(input.filters) && (input.filters.color || input.filters.category)) {
    showProducts = cardsFrom(search.alternatives.map((hit) => hit.product), input.refs);
    // Echo only words we understood; never parrot the customer's whole sentence back as a "product".
    const forWhom = search.unmatchedWords.map((word) => FOR_WHOM[word]).find(Boolean);
    const kind = garmentSaid(input.text, input.filters.category);
    const asked = [forWhom ?? (input.noneForAge && kind !== "kids" ? "kids" : undefined), input.filters.color, kind].filter(Boolean).join(" ");
    const sameKind = search.alternatives.some((hit) => hit.category === "exact" && hit.color !== "none" && hit.withinBudget !== false);
    const lacks = sameKind && !input.noneForAge ? input.lacks?.(showProducts) : undefined;
    const overBudget = Boolean(input.filters.maxPrice) && search.alternatives.some((hit) => hit.withinBudget === false && hit.category !== "none" && hit.color !== "none");
    if (input.noneForAge) {
      const age = input.noneForAge;
      messages.push(
        showProducts.length
          ? pick(
              {
                en: `Sorry, we have no ${asked} for age ${age} right now. Here's what else we have for kids 👇`,
                roman_ur: `Sorry, ${age} saal ke liye ${asked} abhi nahi hai. Bachon ke liye ye dekhein 👇`,
                ur: `معذرت، ${age} سال کے لیے ${asked} ابھی نہیں ہے۔ بچوں کے لیے یہ دیکھیں 👇`,
              },
              language,
            )
          : pick(
              {
                en: `Sorry, we have no ${asked} for age ${age} right now. What else can I show you?`,
                roman_ur: `Sorry, ${age} saal ke liye ${asked} abhi nahi hai. Kuch aur dikhaun?`,
                ur: `معذرت، ${age} سال کے لیے ${asked} ابھی نہیں ہے۔ کچھ اور دکھاؤں؟`,
              },
              language,
            ),
      );
      if (showProducts.length) messages.push(pick({ en: "Any of these work for you?", roman_ur: "Inmein se koi pasand aye?", ur: "ان میں سے کوئی پسند آئے؟" }, language));
    } else if (lacks) {
      // Nothing of the kind has it, and why is said in place of "isn't available".
      messages.push(`${lacks} ${pick({ en: "These are the closest 👇", roman_ur: "Ye milti julti hain 👇", ur: "یہ ملتی جلتی ہیں 👇" }, language)}`);
      messages.push(pick({ en: "Any of these work for you?", roman_ur: "Inmein se koi pasand aye?", ur: "ان میں سے کوئی پسند آئے؟" }, language));
    } else if (showProducts.length && overBudget) {
      messages.push(
        pick(
          {
            en: `Nothing in ${asked} within that budget, but these are close 👇`,
            roman_ur: `Is budget mein ${asked} nahi hai, lekin ye dekh lein 👇`,
            ur: `اس بجٹ میں ${asked} نہیں، لیکن یہ دیکھ لیں 👇`,
          },
          language,
        ),
      );
      messages.push(pick({ en: "Any of these work for you?", roman_ur: "Inmein se koi pasand aye?", ur: "ان میں سے کوئی پسند آئے؟" }, language));
    } else if (showProducts.length) {
      messages.push(
        pick(
          {
            en: `Sorry, ${asked} isn't available right now. These are the closest 👇`,
            roman_ur: `Sorry, ${asked} abhi available nahi hai. Ye milti julti hain 👇`,
            ur: `معذرت، ${asked} ابھی دستیاب نہیں۔ یہ ملتی جلتی ہیں 👇`,
          },
          language,
        ),
      );
      messages.push(pick({ en: "Any of these work for you?", roman_ur: "Inmein se koi pasand aye?", ur: "ان میں سے کوئی پسند آئے؟" }, language));
    } else {
      messages.push(
        pick(
          {
            en: `Sorry, we don't have ${asked} right now.${categories ? ` We do have: ${categories}.` : ""} What else can I show you?`,
            roman_ur: `Sorry, ${asked} abhi nahi hai.${categories ? ` Hamare paas ${categories} hain.` : ""} Kya dikhaun?`,
            ur: `معذرت، ${asked} ابھی نہیں ہے۔${categories ? ` ہمارے پاس ${categories} ہیں۔` : ""} کیا دکھاؤں؟`,
          },
          language,
        ),
      );
    }
  } else if (BROWSE.test(input.text) || WEBSITE.test(input.text)) {
    showProducts = cardsFrom(overview.top, input.refs);
    messages.push(
      pick(
        {
          en: `We have ${categories || "a few pieces"}. Take a look 👇`,
          roman_ur: `Hamare paas ${categories || "kuch items"} hain. Ye dekhein 👇`,
          ur: `ہمارے پاس ${categories || "کچھ چیزیں"} ہیں۔ یہ دیکھیں 👇`,
        },
        language,
      ),
    );
    // The whole catalog is a tap away once the website's address is known.
    messages.push(
      input.website
        ? pick(
            {
              en: "What are you looking for? Or browse everything here: {{catalog}}",
              roman_ur: "Aap ko kya chahiye? Ya poora catalog yahan dekhein: {{catalog}}",
              ur: "آپ کو کیا چاہیے؟ یا پورا کیٹلاگ یہاں دیکھیں: {{catalog}}",
            },
            language,
          )
        : pick({ en: "What are you looking for?", roman_ur: "Aap ko kya chahiye?", ur: "آپ کو کیا چاہیے؟" }, language),
    );
  } else if (input.unopened) {
    return { language, messages: [], showProducts };
  } else if (input.handoffAlreadyPending && !BROWSE.test(input.text)) {
    // Waiting for the team: reassure rather than guess at what they meant.
    messages.push(handoffLine(input));
  } else if (GREETING.test(input.text.trim()) || SMALL_TALK.test(input.text)) {
    messages.push(
      pick(
        {
          en: "Hello! Hope you're doing well 😊 What are you looking for today?",
          roman_ur: "Walaikum assalam! Umeed hai aap theek hain 😊 Bataen, kya dhoond rahe hain?",
          ur: "وعلیکم السلام! امید ہے آپ خیریت سے ہیں 😊 بتائیں، کیا ڈھونڈ رہے ہیں؟",
        },
        language,
      ),
    );
  } else if (ACKNOWLEDGES.test(input.text) || input.letsGo) {
    messages.push(pick({ en: "Sure 😊 If you'd like to see anything else, just tell me.", roman_ur: "Ji 😊 Aur kuch dekhna ho to bata dein.", ur: "جی 😊 اور کچھ دیکھنا ہو تو بتا دیں۔" }, language));
  } else if (input.orderWaits) {
    // "G-9" while we ask for their address: nobody could read it, so it is asked for again.
    messages.push(input.orderWaits);
  } else {
    messages.push(
      pick(
        {
          en: `I didn't quite get that.${categories ? ` We have ${categories}.` : ""} Tell me the item, colour or size you want?`,
          roman_ur: `Main samjha nahi.${categories ? ` Hamare paas ${categories} hain.` : ""} Item, rang ya size bata dein?`,
          ur: `میں سمجھا نہیں۔${categories ? ` ہمارے پاس ${categories} ہیں۔` : ""} چیز، رنگ یا سائز بتا دیں؟`,
        },
        language,
      ),
    );
  }

  if (input.sizeAgain && !asksSize(messages)) {
    const question = askBy(input.sizeAgain);
    messages.splice(2, messages.length, `${pick({ en: "And for your order:", roman_ur: "Aur order ke liye:", ur: "اور آرڈر کے لیے:" }, language)} ${question.charAt(0).toLowerCase()}${question.slice(1)}`);
  }
  if (input.late) {
    messages[0] = `${lateApology(language)} ${messages[0]}`;
  }
  // Mentioned once, after the actual answer, so the reply still opens like a person would.
  if (input.firstContact && !input.wantsHuman) messages[0] = `${messages[0]}\n\n${disclosure(language)}`;
  return { language, messages: messages.slice(0, 3), showProducts };
}
