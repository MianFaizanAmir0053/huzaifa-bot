import type { CatalogItem } from "../catalog/search";
import type { ShopSettings } from "../shop/settings";
import { fabricOf, tokenize } from "../catalog/vocabulary";
import { shopTopicsIn } from "./shop-topics";

// Messages about pieces the customer was just shown (or replied to) that name no product themselves.

// "fit" asks which size they need, "no" turns the piece down, "this" is any other word about it: "ye chahiye", "available
// hai?", "nice".
export type FollowUp = "no" | "chart" | "cheaper" | "colours" | "more" | "price" | "fit" | "sizes" | "outfit" | "this";

const FOLLOW_UPS: readonly (readonly [FollowUp, RegExp])[] = [
  // "Ye nahi chahiye, aur dikhao", "aur kuch nahi hai?"
  ["more", /(?<![\p{L}\p{N}])(?:nah?i+n?|nai|nhi|نہیں)(?![\p{L}\p{N}]).*(?<![\p{L}\p{N}])(?:aur|or|koi|kuch|dusr\w*|doosr\w*|اور|کوئی|کچھ)\s.*(?:\bdikh\w*|\bshow\b|دکھا)|\b(?:aur|or)\s+kuch\s+(?:nah?i+n?|nai|nhi)\s+(?:hai|he|h)\b[^?؟]*[?؟]/iu],
  ["no", /\b(?:nah?i+n?|nai|nhi)\s+(?:chah\w+|chaiy?e\w*|pasand|lena|leni|lene)\b|\bpasand\s+(?:nah?i+n?|nai|nhi)\b|\b(?:do\s?n[o']?t|not)\s+(?:want|need|like|interested)\b|^\W*(?:kuch\s+)?(?:no|nope|nah?i+n?|nai|nhi)(?:\s+(?:bhai|sir|yaar|abhi|thanks?|thank\s+you|shukriy?a))*\W*$|\b(?:rehn[ey]|rhn[ey])\s*(?:do|de|dein|den|dain|dijiye)\b|\bchh?o[rd]+\s*(?:do|de|dein|den|dain)\b|^\W*abhi\s+(?:nah?i+n?|nai|nhi)\W*$|نہیں\s*چاہیے|پسند\s*نہیں|رہنے\s*د|چھوڑ\s*د/iu],
  ["chart", /\bsize\s*(?:chart|guide|table)\b|\bmeasurements?\b|\bnaa?p\b|سائز\s*(?:چارٹ|گائیڈ)|ناپ/iu],
  ["cheaper", /\bsast\w+|\bcheap\w*|\b(?:kam|low|lower|less)\s+(?:price|qeemat|keemat|rate|range|budget|paisa?y?e?n?|expensive)\b|\bme?a?hn?g\w+|\b(?:expensive|costly)\b|سست|مہنگ/iu],
  ["colours", /\b(?:colou?rs?|clrs?|rang|shades?)\b|رنگ|کلر/iu],
  [
    "more",
    /\b(?:koi|kuch)\s+(?:aur|or|dusr\w*|doosr\w*|different)\b(?!\s+sizes?\b)|\b(?:aur|or)\s+(?:bhi\s+)?(?:dikh\w*|dekh\w*|bhej\w*|show|design\w*|options?|variet\w*|items?|models?|cheez\w*|hai|hain)\b|\b(?:more|others?|another|else|different|next|similar)\b(?!\s+sizes?\b)|\bis\s+(?:jais[aie]|tarah|type)\b|\b(?:nay[aei]|new)\s+(?:design\w*|maal|stock|arrivals?|collection)\b|^\W*(?:aur|or)\W*$|اور\s*(?:بھی\s*)?(?:دکھا|ہے|ہیں)|(?:کوئی|کچھ)\s*اور|مزید/iu,
  ],
  ["price", /\b(?:prices?|qeemat|qimat|keemat|kimat|rates?|costs?|daam|how\s+much)\b|\bkitn\w+\s+(?:k[aie]|mein|rs|rup\w+|pai?s\w+|pe?s[ae]y?)\b|^\W*(?:ye\w*|is|wo\w*)?\s*kitn\w+\s*(?:hai|he|hy)?\W*$|قیمت|ریٹ|کتنے\s*(?:کا|کی|کے)/iu],
  ["fit", /\bfit(?:ting)?\b|\b(?:mera|mujhe|mujh|my|me)\s+(?:ko\s+)?(?:kau?n\w*\s+|kon\w*\s+)?size\b|\bsize\s+(?:sahi|theek|thik|behtar|suit)\b|\bwhat\s+size\s+(?:should|do|would)\b|فٹ/iu],
  ["sizes", /\bsizes\b|^\W*(?:aur\s+|or\s+)?size\W*$|\b(?:kau?n\w*|kon\w*|which|what|kya|kia|kitne|available|all)\s+(?:kau?n\w*\s+|kon\w*\s+|se\s+)?size\b|\bsize\s+(?:kya|kia|kau?n\w*|kon\w*|available|hain|hai|bata\w*|btao)\b|سائز/iu],
  ["this", /\b(?:available|avail\w*|stock|mil\w*|chah\w+|chaiy?e\w*|pasand|want|like|need|details?|info|nice|good|beautiful|lovely|love|zabar?dast|pyar[aie]|khoo?bsurat|achh?[aie]\s+(?:h|hai|hain|he|hy|lag\w*|design|piece|cheez)|best|this|that|it|ye|yeh|yehi|yahi|wo|woh|wali|wala|wale|bhej\w*|bhijwa\w*|parcel)\b|یہ|چاہیے|پسند|دستیاب/iu],
  // "Iska link bhejo" wants the piece's page, "website ka link" the whole catalog.
  ["this", /^(?!.*\b(?:web\s?site|site|catalog(?:ue)?)\b).*\blinks?\b/iu],
];

// "That's all, thanks" is no word about the piece.
const CLOSES = /\b(?:thanks|thank\s*(?:you|u)|thx|shukriy?a|jazak\w*|that'?s\s+(?:all|it|fine)|bas|bye|(?:allah|khuda)\s*hafiz)\b|شکریہ|اللہ\s*حافظ/iu;

// "Delivery kitne ki hai? COD hai?" asks about the shop, not about the pieces, unless the price comes along ("price aur
// delivery?", "delivery ke sath kitne ki?").
const PARTS = /(?<=[.!?۔؟,،;\n])|\s+(?=(?:aur|or|and|اور)\s|&)/iu;
const PRICE_TOO = /\b(?:prices?|qeemat|qimat|keemat|kimat|rates?|total|sath|saath|samet|with)\b|قیمت|ریٹ|ساتھ/iu;
function withoutShopQuestions(text: string): string {
  if (!shopTopicsIn(text).length) return text;
  return text.split(PARTS).filter((part) => !shopTopicsIn(part).length || PRICE_TOO.test(part)).join(" ").trim();
}

export function followUpIn(text: string): FollowUp | undefined {
  const aboutPieces = withoutShopQuestions(text);
  const found = FOLLOW_UPS.find(([, pattern]) => pattern.test(aboutPieces))?.[0];
  return found === "this" && CLOSES.test(text) ? undefined : found;
}

// "Pics bhejo", "is ki tasveer?": a picture of a piece.
export const asksForPhoto = (text: string): boolean => /\b(?:pics?|pix|pictures?|photos?|photu|fotos?|images?|tasveer\w*|tasweer\w*)\b|تصویر|تصاویر|فوٹو|پکچر/iu.test(text);

// "Is ke saath kya pehnun?", "iske sath konsi pant achi lagegi", "what goes with this": what to wear with a piece.
const WORN_WITH =
  /\b(?:is|iss|us|in|un|ye|yeh|this|it)\s*k(?:e|ay|i)?\s*s(?:aa?|aat)th?\b(?=[^.!?؟\n]*\b(?:kya|kia|kau?n\w*|kon\w*|koi|kuch|ach\w+|jach\w*|match\w*|pehn\w*|dikh\w*|suit)\b)|\b(?:go(?:es)?|wear|match(?:es)?|pair)\s+(?:well\s+|nicely\s+|it\s+|this\s+)?with\s+(?:it|this|these)\b|اس\s*کے\s*ساتھ(?=[^۔؟\n]*(?:کیا|کون|کوئی|کچھ|اچھ|میچ|پہن|دکھا))/iu;
export const asksWhatGoesWith = (text: string): boolean => WORN_WITH.test(text);

// Words that point at a piece instead of looking for one: "ye hoodie", "bdg wali".
export const POINTS_AT = /\b(?:ye|yeh|yh|yehi|yahi|is|iss|isme|isk[aie]|ismein|in|ink[aie]|inmein|this|these|it|its|that|those|wo|woh|us|usk[aie]|wal[aiey])\b|یہ|اس\s|ان\s|والا|والی|والے/iu;

// What only somebody who can look at the piece knows, unless the shop wrote it down.
export type PieceTopic = "fabric" | "original" | "discount" | "bulk" | "photos" | "measurements" | "wearer";

export const PIECE_TOPICS: Record<PieceTopic, string> = {
  fabric: "the fabric or quality",
  original: "whether it's original",
  discount: "a lower price or discount",
  bulk: "a bulk or wholesale order",
  photos: "real photos or a video",
  measurements: "its measurements",
  wearer: "who it's made for",
};

const ASKED: Record<PieceTopic, RegExp> = {
  fabric: /\b(?:fabrics?|febric|fabrik|materials?|stuff|kapr[ae]|kapda|quality|qualty|quilty|gsm)\b|کپڑا|فیبرک|کوالٹی/iu,
  original: /\b(?:original|orignal|orginal|orijinal|genuine|authentic|asli|replica|fake|naqli|duplicate|(?:first|1st|master)\s+copy|copy)\b|اصلی|اوریجنل|کاپی/iu,
  discount: /\bdis?co?u?n?t\w*\b|\b(?:last|final|best|munasib)\s+(?:price|rate|qeemat|keemat)\b|\bkam\s+(?:kar|kr|ho|karo|krein|karen)\w*\b|\bkuch\s+kam\b|\briayat\b|(?<!\bfor\s)\bsale\b|\boffers?\b|رعایت|ڈسکاؤنٹ|کم\s*(?:کر|ہو)/iu,
  bulk: /\b(?:bulk|whole\s?sal\w*|holsale|thok|resell\w*|resale)\b|\b\d{2,}\s*(?:pcs|pieces?|adad)\b|ہول\s*سیل|تھوک/iu,
  photos: /\b(?:videos?|vedio|vdo)\b|\b(?:real|live|asli|original|actual|back|side|front|close[\s-]?up)\s+(?:side\s+)?(?:ki\s+)?(?:pics?|pictures?|photos?|images?|tasveer\w*)\b|ویڈیو/iu,
  measurements: /\b(?:length|lenght|lambai|shoulders?|width|chorai|inseam|thigh|mohri)\b|لمبائی/iu,
  wearer: /(?!)/u,
};
// These also look for a piece ("garam kapray", "ladies hoodie"), so they ask about one only when the message points at it.
const POINTED: Partial<Record<PieceTopic, RegExp>> = {
  fabric: /\b(?:garam|warm|cotton|polyester|wool\w*|fleece|stretch\w*|mot[ai]|patl[ai]|thick|thin|soft|naram|wash\w*|shrink\w*)\b|گرم|کاٹن/iu,
  wearer: /\b(?:mens?|women|womens|ladies|gents|girls?|boys?|larki\w*|larko\w*|unisex|kids|bachon?\w*)\b|لڑکی|لڑکو|خواتین|بچوں/iu,
};
// "Achay fabric ki shirt dikhao" looks for a piece as well.
const LOOKS_FOR = /\b(?:dikh\w*|dekhn\w*|chah\w+|chaiy?e\w*|show|looking|need|want)\b|دکھا|چاہیے/iu;

// "Iska collar hai?", "is this fleece?": what this very piece is like, not a wish for others ("collar wali dikhao").
const THIS_ONE = /\b(?:ye|yeh|yh|iss?\s*(?:k[aieoy]|me|mein|men|main)|in\s*(?:k[aieoy]|me|mein|men|main)|this|these|it|its)\b|یہ|اس\s|ان\s/iu;
export const asksAboutIt = (text: string): boolean => THIS_ONE.test(text) && !LOOKS_FOR.test(text) && /[?؟]|\b(?:hai|hain|he|hy|kya|does|has|have|is|are)\b|ہے|ہیں|کیا/iu.test(text);

export function pieceTopicsIn(text: string, pointed: boolean): PieceTopic[] {
  const looks = LOOKS_FOR.test(text);
  const asked = (topic: PieceTopic) => {
    if (topic === "photos" || topic === "discount" || topic === "bulk") return ASKED[topic].test(text);
    return !looks && (ASKED[topic].test(text) || Boolean(pointed && POINTED[topic]?.test(text)));
  };
  const topics = (Object.keys(PIECE_TOPICS) as PieceTopic[]).filter(asked);
  // "Original pic bhejo" wants a photo, not proof.
  return topics.includes("photos") ? topics.filter((topic) => topic !== "original") : topics;
}

// What a reply may not say on a topic by itself, besides the words that ask about it.
const CLAIMED: Partial<Record<PieceTopic, RegExp>> = {
  fabric: /\b(?:soft|comfort\w*|premium|breathable|light\s?weight|winters?|summers?|(?:best|achh?[aie]|good|great)\s+(?:h|hai|he|hy|quality|fabric|material))\b/iu,
  original: /\b(?:imported|export|leftovers?|branded)\b|100\s*%/iu,
  discount: /\b(?:fix(?:ed)?|final|off)\b/iu,
  measurements: /\d\s*(?:inch\w*|in\b|cms?\b|["”])/iu,
};
const COLOUR = /\b(?:colou?rs?|clrs?|rang|shades?)\b|رنگ|کلر/iu;
const LEFT_OPEN = /\b(?:team|check\w*|confirm\w*|pata|maloom|batay\w+|bata\s?d\w+|ya\s+nah\w+|whether|if|about|baa?re|not\s+sure|ask\w*|poo?c?hh?\w*|let\s+you\s+know|record\w*|likh[aie])\b|ٹیم|چیک|کنفرم|بتا|پتا|معلوم|یا\s+نہیں/iu;
const clausesOf = (text: string) => text.split(/[.!?۔؟,،;\n]+|\p{Extended_Pictographic}+|\b(?:lekin|magar|but|however)\b/iu);

// How a reply treats such a topic: "said" something itself ("Iska fabric soft hai"), "left" it to the team ("fabric ka team
// batayegi"), or neither. Colours: a colour's name, or "" for any.
export function saysOn(text: string, topics: readonly PieceTopic[], colour?: string): "said" | "left" | undefined {
  // "Brown or green": any of them, and "brown, green ya black" is one thing said.
  const colours = (colour ?? "").toLowerCase().split(/, | or /).filter(Boolean);
  const whole = colours.length > 1 ? text.replace(new RegExp(`(${colours.join("|")})\\s*[,،]\\s*(?=${colours.join("|")})`, "giu"), "$1 / ") : text;
  const onTopic = (clause: string) =>
    topics.some((topic) => ASKED[topic].test(clause) || POINTED[topic]?.test(clause) || CLAIMED[topic]?.test(clause)) || (colour !== undefined && (COLOUR.test(clause) || colours.some((name) => clause.toLowerCase().includes(name))));
  const clauses = clausesOf(whole).filter(onTopic);
  return clauses.some((clause) => !LEFT_OPEN.test(clause)) ? "said" : clauses.length ? "left" : undefined;
}

// "Team real photo bhej degi", "our team will share pictures": a picture that only comes later.
export const promisesPhoto = (text: string): boolean =>
  clausesOf(text).flatMap((clause) => clause.split(/\s(?:aur|and|اور)\s/iu)).some((clause) => asksForPhoto(clause) && /\bteam\b|ٹیم/iu.test(clause));

// "Qeemat team batayegi", "I don't have the price": a reply that leaves out the price of a piece, which is in the data.
const PRICE = /\b(?:prices?|qeemat|qimat|keemat|kimat|rates?)\b|قیمت|ریٹ/iu;
const CANT_SAY = /\b(?:team|confirm\w*|nah?i+n?|nai|nhi|not|don'?t|can'?t|cannot|unable)\b|ٹیم|کنفرم|نہیں/iu;
const OTHER_PRICE = /\b(?:deliver\w*|shipping|charges?|kam|low\w*|less|cheap\w*|sast\w+|discount\w*|last|final|best|bulk|whole\s?sale)\b|ڈیلیوری|رعایت|سست|کم\s/iu;
export const withholdsPrice = (text: string): boolean => clausesOf(text).some((clause) => PRICE.test(clause) && CANT_SAY.test(clause) && !OTHER_PRICE.test(clause));

// The shop's own lines on what they ask (About, other info, a piece's description or fabric), and what no line answers.
export function answerPieceTopics(topics: readonly PieceTopic[], shop: ShopSettings, pieces: readonly CatalogItem[], nameOf: (piece: CatalogItem) => string): { known: string[]; unknown: PieceTopic[] } {
  const facts = pieces.flatMap((piece) => (piece.facts ?? []).map((fact) => ({ fact, line: `${nameOf(piece)}: ${fact}` })));
  const lines = [...facts.map(({ line }) => line), ...[shop.about, shop.otherFaq, ...pieces.map((piece) => piece.description)].flatMap((text) => text.split(/\n+|(?<=[.!?۔])\s+/)).map((line) => line.trim())];
  const answer = { known: [] as string[], unknown: [] as PieceTopic[] };
  for (const topic of topics) {
    const ofFabric = facts.filter(({ fact }) => tokenize(fact).some((word) => fabricOf(word)));
    const fabrics = topic === "fabric" ? [...pieces.flatMap((piece) => (piece.material ? [`${nameOf(piece)}: ${piece.material}`] : [])), ...ofFabric.map(({ line }) => line)] : [];
    const said = fabrics.length ? fabrics : lines.filter((line) => ASKED[topic].test(line) || POINTED[topic]?.test(line));
    if (said.length) answer.known.push(...new Set(said));
    else answer.unknown.push(topic);
  }
  return answer;
}
