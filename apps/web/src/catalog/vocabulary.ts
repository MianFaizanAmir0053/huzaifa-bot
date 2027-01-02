// Shop vocabulary: how Pakistani customers write colours and garments (English, Roman Urdu, Urdu script).
// Every surface word maps to one English concept so "laal kameez", "سرخ قمیض" and "red shirt" search alike.

type ConceptTable = Record<string, readonly string[]>;

export const COLOR_CONCEPTS: ConceptTable = {
  red: ["red", "laal", "lal", "surkh", "لال", "سرخ", "ریڈ"],
  maroon: ["maroon", "burgundy", "wine", "crimson", "mehroon", "میرون"],
  black: ["black", "kala", "kaala", "kali", "kaali", "siyah", "کالا", "کالی", "کالے", "سیاہ", "بلیک"],
  white: ["white", "safaid", "safed", "sufaid", "sufed", "سفید", "وائٹ"],
  offwhite: ["offwhite", "cream", "ivory", "beige", "fawn", "skin"],
  blue: ["blue", "neela", "nila", "neeli", "nili", "نیلا", "نیلی", "نیلے", "بلیو"],
  navy: ["navy", "navyblue", "نیوی"],
  skyblue: ["sky", "skyblue", "aasmani", "asmani", "turquoise", "firozi", "feroza", "teal"],
  green: ["green", "hara", "hari", "sabz", "ہرا", "ہری", "ہرے", "سبز", "گرین", "emerald"],
  olive: ["olive", "mint", "bottlegreen", "seagreen", "zaituni"],
  yellow: ["yellow", "peela", "pila", "peeli", "pili", "zard", "پیلا", "پیلی", "زرد", "ییلو"],
  mustard: ["mustard", "lemon"],
  orange: ["orange", "narangi", "naranji", "rust", "اورنج"],
  pink: ["pink", "gulabi", "گلابی", "پنک", "peach", "rose", "magenta"],
  purple: ["purple", "jamni", "baingani", "lilac", "lavender", "plum", "mauve", "جامنی", "پرپل"],
  brown: ["brown", "bhura", "bhoora", "camel", "tan", "khaki", "coffee", "بھورا", "براؤن", "خاکی"],
  grey: ["grey", "gray", "surmai", "silver", "ash", "charcoal", "سرمئی", "گرے"],
  gold: ["gold", "golden", "sunehri", "sunehra", "سنہری"],
  multi: ["multi", "multicolor", "multicolour", "printed", "rangeen"],
};

// Colour families, so "no red, but here's maroon" works as a close alternative.
export const COLOR_FAMILIES: readonly (readonly string[])[] = [
  ["red", "maroon", "pink", "orange"],
  ["blue", "navy", "skyblue"],
  ["green", "olive"],
  ["white", "offwhite"],
  ["black", "grey"],
  ["yellow", "mustard", "gold", "orange"],
  ["brown", "offwhite", "orange"],
  ["purple", "pink"],
];

export const CATEGORY_CONCEPTS: ConceptTable = {
  shirt: ["shirt", "shirts", "qameez", "kameez", "kamees", "qamees", "qamiz", "top", "tops", "قمیض", "شرٹ", "شرٹس"],
  polo: ["polo", "polos", "پولو"],
  kurta: ["kurta", "kurtas", "kurti", "kurtis", "kurtay", "kurtey", "kurte", "کرتا", "کرتی"],
  tshirt: ["tshirt", "tshirts", "tee"],
  sweatshirt: ["sweatshirt", "sweatshirts"],
  hoodie: ["hoodie", "hoodies", "hoody", "hoddie", "hudi", "huddi", "ہوڈی", "ہوڈیز", "ہوڈیاں", "ہڈی"],
  zipper: ["zipper", "zippers", "زپر"],
  sweater: ["sweater", "sweaters", "jersey", "jarsi", "jersi", "pullover", "cardigan", "سویٹر", "سویٹرز", "جرسی"],
  tracksuit: ["tracksuit", "tracksuits"],
  jeans: ["jeans", "jean", "جینز", "جینس"],
  shorts: ["shorts", "nikkar", "شارٹس", "نیکر"],
  boxer: ["boxer", "boxers"],
  belt: ["belt", "belts", "بیلٹ"],
  cap: ["cap", "caps", "topi", "کیپ", "ٹوپی"],
  socks: ["socks", "sock", "jurab", "jurabein", "juraab", "moze", "جراب", "جرابیں", "موزے"],
  suit: ["suit", "suits", "jora", "joda", "jorra", "jore", "joray", "2piece", "3piece", "جوڑا", "سوٹ"],
  shalwar: ["shalwar", "salwar", "shalwaar", "trouser", "trousers", "pant", "pants", "pent", "pents", "pajama", "pyjama", "capri", "شلوار", "ٹراؤزر", "ٹراؤزرز", "پینٹ", "پینٹس", "پاجامہ"],
  dupatta: ["dupatta", "duppata", "dopatta", "chunri", "chunni", "scarf", "stole", "shawl", "دوپٹہ", "شال"],
  shoes: ["shoes", "shoe", "joota", "joote", "jootay", "juta", "sandal", "sandals", "chappal", "chappals", "khussa", "heels", "sneakers", "جوتا", "جوتے"],
  abaya: ["abaya", "abayas", "burqa", "burka", "hijab", "عبایا", "برقع"],
  frock: ["frock", "frocks", "maxi", "gown", "dress", "dresses", "فراک"],
  lehenga: ["lehenga", "lehnga", "lengha", "sharara", "gharara", "لہنگا"],
  waistcoat: ["waistcoat", "koti", "vest"],
  jacket: ["jacket", "jackets", "coat", "jkt", "جیکٹ", "جیکٹس", "کوٹ"],
  // Not "bache/bachay": on its own that means "left in stock" ("kitne bachay hain"); normalizeText reads "bachay ke liye".
  kids: ["kids", "kid", "baby", "bachon", "children"],
};

// Garments customers use interchangeably ("shirt" for a kameez or kurta top).
export const CATEGORY_FAMILIES: readonly (readonly string[])[] = [
  ["shirt", "kurta", "tshirt", "polo"],
  ["jacket", "hoodie", "zipper", "sweatshirt", "sweater"],
  ["jeans", "shalwar"],
  ["tracksuit", "shalwar"],
  ["suit", "kurta", "shirt"],
  ["frock", "lehenga"],
  ["abaya", "dupatta"],
];

export const FABRIC_CONCEPTS: ConceptTable = {
  lawn: ["lawn", "لان"],
  cotton: ["cotton", "sooti", "suti", "khaddar", "khadar", "khaddi"],
  chiffon: ["chiffon", "shiffon"],
  silk: ["silk", "resham", "reshmi", "raw silk"],
  linen: ["linen", "lenin"],
  wool: ["wool", "woolen", "woollen", "oon", "karandi"],
  velvet: ["velvet", "makhmal"],
  denim: ["denim", "jeans"],
  fleece: ["fleece", "flees", "fleese", "fleec", "flece", "فلیس"],
  leather: ["leather", "chamra", "chamre", "لیدر", "چمڑا", "چمڑے"],
  corduroy: ["corduroy", "cordroy", "corduray"],
  polyester: ["polyester"],
  nylon: ["nylon"],
  terry: ["terry"],
  sherpa: ["sherpa"],
  parachute: ["parachute"],
};

// Words that carry no product meaning in chat ("bhai, apke paas ... hai?").
const STOP_WORD_LIST = [
  "a", "an", "the", "my", "mine", "is", "are", "am", "do", "does", "you", "your", "have", "has", "any", "some", "show", "me", "i", "want",
  "need", "please", "pls", "plz", "for", "of", "in", "on", "with", "and", "or", "to", "it", "this", "that", "what", "which",
  "available", "availabe", "avail", "stock", "size", "sizes", "price", "rate", "much", "how", "can", "get", "send", "pic", "pics",
  "hai", "ha", "hain", "hy", "he", "ho", "na", "hoga", "hogi", "ka", "ki", "ke", "ko", "mein", "me", "mai", "main", "se", "sy", "koi",
  "kuch", "kya", "kia", "aap", "ap", "apke", "apka", "apki", "aapke", "aapka", "paas", "pas", "pass", "chahiye", "chahye",
  "chaiye", "dikhao", "dikha", "dikhayen", "bhejo", "bhej", "dein", "do", "de", "abhi", "yr", "yar", "yaar", "bhai", "bro",
  "brother", "sis", "sister", "sir", "madam", "maam", "ji", "jee", "g", "hy", "wala", "wali", "walay", "wale", "bhi", "b",
  "mujhe", "muje", "mjhe", "mera", "meri", "mere", "dono", "donon", "teeno", "teenon", "both", "sath", "saath",
  "pehla", "pehli", "doosra", "doosri", "dusra", "dusri", "dosra", "dosri", "teesra", "teesri", "aata", "aati", "aate", "kitne", "kitna", "kitni", "hum", "humein", "hume", "ye", "yeh", "wo", "woh", "or", "aur", "ya", "liye", "lie", "bohat", "bohot", "bahut", "bht", "acha", "achha", "ok", "okay",
  "کیا", "ہے", "ہیں", "کا", "کی", "کے", "میں", "سے", "آپ", "پاس", "کوئی", "چاہیے", "دکھائیں", "بھائی",
  // The same in Urdu script, for those who write or dictate it.
  "یہ", "وہ", "یہی", "وہی", "اس", "ان", "اسے", "انہیں", "کو", "پر", "تک", "اور", "یا", "بھی", "تو", "پھر", "لیکن", "مگر", "اگر", "جی", "ہاں", "نہیں", "نا", "نہ", "ہی", "ہو", "ہوں", "ہوگا", "ہوگی", "ہوگئی", "ہوتا", "ہوتی",
  "تھا", "تھی", "تھے", "گا", "گی", "گے", "رہا", "رہی", "رہے", "کر", "کریں", "کرو", "کرنا", "کرنی", "کرنے", "کردیں", "کردو", "سکتا", "سکتی", "سکتے", "دیں", "دے", "دو", "دینا", "دیجیے", "دیجئے", "لیں", "لو", "لینا", "لینی", "لے", "لوں", "لیے", "لئے",
  "چاہئے", "چاہیئے", "چاہتا", "چاہتی", "مجھے", "ہمیں", "میرا", "میری", "میرے", "ہمارا", "ہماری", "ہمارے", "آپکے", "آپکا", "آپکی", "اپنا", "اپنی", "اپنے", "کتنا", "کتنے", "کتنی", "کونسا", "کونسی", "کونسے", "سا", "سی", "کیسا", "کیسی", "کیسے", "کب", "کہاں", "کدھر", "کیوں",
  "قیمت", "قیمتیں", "ریٹ", "پرائس", "پیسے", "روپے", "روپیہ", "سستا", "سستی", "سستے", "مہنگا", "مہنگی", "مہنگے", "کم", "زیادہ", "اچھا", "اچھی", "اچھے", "ٹھیک", "بہت", "پیارا", "پیاری", "خوبصورت", "زبردست", "شاندار", "پسند", "پسندیدہ",
  "دکھاؤ", "دکھا", "دکھائے", "دکھانا", "دکھادیں", "دیکھنا", "دیکھیں", "دیکھنی", "دیکھنے", "بھیجیں", "بھیجو", "بھیج", "بھیجنا", "بھیجیے", "بھیجئے", "تصویر", "تصویریں", "تصاویر", "فوٹو", "ویڈیو", "پکچر", "پکچرز", "لنک", "سائز", "سائیز", "ناپ", "چارٹ", "رنگ", "کلر", "کپڑا", "ڈسکاؤنٹ", "رعایت",
  "والا", "والی", "والے", "پہلا", "پہلی", "پہلے", "دوسرا", "دوسری", "دوسرے", "تیسرا", "تیسری", "تیسرے", "آخری", "نمبر", "دونوں", "تینوں", "سب", "سارے", "ساری", "ایک", "کچھ", "کسی", "جو", "جس", "اب", "ابھی", "آج", "کل", "ذرا", "بس", "صرف", "دوبارہ", "ساتھ", "جیسا", "جیسی", "جیسے", "طرح", "مزید", "ایسا", "ایسی", "ایسے",
  "ڈیلیوری", "ڈلیوری", "ڈیلیور", "چارجز", "پیمنٹ", "ادائیگی", "ایڈوانس", "کوریئر", "پارسل", "پتہ", "پتا", "ایڈریس", "دکان", "شاپ", "لوکیشن", "ٹائم", "ٹائمنگ", "وقت", "دن", "دنوں", "شہر", "کیش", "کیا", "سلام", "وعلیکم", "مہربانی", "براہ", "کرم", "پلیز", "ہیلو", "ہائے", "بہن", "سر", "میڈم", "فون",
  "بتائیں", "بتا", "بتاؤ", "بتادیں", "معلوم", "معلومات", "تفصیل", "چیک", "موجود", "دستیاب", "سٹاک", "اسٹاک", "ملے", "ملیں", "مل", "جائے", "جائیں", "آئے", "آئیں", "آ", "گئی", "گیا", "بالکل", "ضرور", "اوکے", "عمر", "سال", "بیٹا", "بیٹی", "پہننا", "پہنتا", "پہنتی",
  // Greetings, small talk and chat verbs: never product words.
  "hi", "hii", "hello", "helo", "hey", "hy", "salam", "salaam", "slam", "assalam", "asalam", "alaikum", "alaykum", "aoa", "walaikum",
  "wsalam", "how", "kaise", "kese", "kaisay", "haal", "hal", "theek", "thik", "fine", "good", "morning", "evening", "night",
  "thanks", "thank", "shukriya", "shukria", "jazakallah", "who", "kon", "kaun", "call", "phone", "number", "baat", "bat", "krni",
  "karni", "karna", "krna", "karo", "kro", "sakta", "sakti", "sakte", "hon", "hoon", "hun", "yes", "no", "haan", "han", "nahi",
  "nhi", "nai", "ok", "okay", "okk", "done", "please", "zaroor", "bata", "batao", "btao", "bataen", "info", "detail", "details",
  "السلام", "علیکم", "شکریہ", "کون", "بات", "کال",
  "pe", "par", "py", "per", "tak", "kam", "under", "below", "max", "upto", "budget", "rs", "pkr", "rupees", "rupee", "rupay",
  "rupaye", "andar", "less", "than", "around", "about",
  // Everyday words of a question about a piece: "mil jayega?", "ye kaisa rahega?", "will it fit me?".
  "mil", "mile", "milega", "milegi", "milenge", "milay", "milta", "milti", "milte", "jaye", "jayega", "jayegi", "jaega", "jaegi", "ga", "gi", "ge",
  "aye", "aaye", "ayega", "ayegi", "aayega", "aayegi", "aaega", "aega", "rahe", "rahega", "rahegi", "rhega", "rhegi", "raha", "rahi", "kar", "kr", "den", "dena",
  "dijiye", "lo", "lein", "len", "lena", "leni", "rakh", "rakhein", "laga", "lagega", "lagegi", "lagta", "lagti", "pasand", "kab", "kahan", "kaisa", "kaisi", "kesa",
  "kesi", "konsa", "konsi", "konse", "kaunsa", "kaunsi", "kaunse", "kitnay", "paise", "paisay", "pese", "daam", "cost", "bhejein", "bhejen", "bhejna", "bhejdo", "dekho",
  "dekhna", "dekhao", "dikhana", "dikhaen", "dikhain", "sirf", "bas", "phir", "lekin", "magar", "agar", "toh", "tou", "zyada", "sasta", "sasti", "saste", "mehnga",
  "mehngi", "mehnge", "expensive", "cheap", "cheaper", "colour", "colours", "color", "colors", "rang", "chart", "guide", "discount", "video", "fabric", "stuff", "material",
  "will", "would", "could", "should", "be", "was", "were", "if", "not", "there", "these", "those", "them", "they", "its", "one", "ones", "like", "looking", "also",
  "sab", "sabhi", "sara", "sare", "saray", "iska", "iski", "iske", "isko", "uska", "uski", "uske", "usko", "inka", "inki", "inke", "unka", "unki", "unke", "apna", "apni", "apne", "aapki",
  "hamara", "hamare", "jo", "jis", "kis", "kisi", "hona", "hota", "hoti", "pehen", "pehnna", "pehnne", "bataein", "batain", "batayein", "maloom", "pata", "check", "link", "links", "nap", "naap", "measurement", "measurements",
  "buhat", "pyari", "pyara", "pyare", "khoobsurat", "khubsurat", "zabardast", "zabrdast", "lovely", "beautiful", "amazing", "awesome", "kamaal", "kamal", "behtareen", "shandar", "wow", "perfect", "great",
  "last", "final", "real", "pic", "pics", "photo", "photos", "picture", "pictures", "image", "images", "video", "videos", "option", "options", "variety", "jaisa", "jaisi", "jaise", "jesa", "jesi", "tarah", "similar", "same",
  "bhej", "bhijwa", "parcel", "send", "share",
  // "Yehi dikha do", "inki tasveerein bhejein", "live pics".
  "yehi", "yahi", "yhi", "wohi", "wahi", "inhe", "inhen", "inhein", "unhe", "unhen", "unhein", "dekh", "dekhen", "dekhein", "dekhni", "dekhne", "dikhaye", "dikhaiye", "bhejiye", "bhejdein", "tasveer", "tasveeren", "tasveerein", "tasweer", "live",
  // Questions about the shop ("price aur delivery charges bta dein", "cod hai?"): shop-topics.ts reads them.
  "delivery", "deliver", "delivered", "charge", "charges", "shipping", "courier", "cod", "payment", "payments", "pay", "advance", "address", "location", "shop", "dukan", "dukaan", "store",
  "din", "day", "days", "when", "where", "kidhar", "time", "timing", "timings", "city", "bta", "btado", "batado", "btaen", "btaye",
  "saal", "sal", "year", "years", "yrs", "age", "umar", "umr", "beta", "bete", "betay", "beti", "chal", "chalo", "chalen", "chalein", "chalega", "chalegi",
  // "Mera kehna tha ke ... mein se bana dein", "brown shades mein", "Nike ka logo".
  "kehna", "keh", "kaha", "bola", "matlab", "mean", "tha", "thi", "thay", "karein", "karen", "krein", "karain", "kren", "bana", "banao", "bna", "shade", "shades", "logo", "logos", "لوگو", "شیڈ", "شیڈز", "کہنا", "کہا", "مطلب", "بنا",
  "all", "other", "more", "from", "as", "so", "now", "today", "tell", "know", "let", "we", "our", "his", "her", "details", "different", "another", "something", "else",
  // Sizes are read separately; they are not product words.
  "xxs", "xs", "s", "m", "l", "xl", "xxl", "xxxl", "small", "medium", "large", "extra", "free",
];

const lookup = (table: ConceptTable): Map<string, string> => {
  const map = new Map<string, string>();
  for (const [concept, words] of Object.entries(table)) for (const word of words) map.set(normalizeText(word), concept);
  return map;
};


// Whom a piece is for, by who they are to the customer. "Beta" and "bhai" alone only address someone.
const MINE = "(?:my|our|mer[aeiy]|hamar[aeiy]|apn[aeiy]|میر[اےی]|اپن[اےی])";
const THEIR_AGE_OR = "(?=\\s+(?:k[aeio]y?|is|hai|he|abhi|کے|کی|کا|کو|ہے|\\d{1,2})(?![\\p{L}\\d]))";
const relative = (words: string) => new RegExp(`(?<!\\p{L})(?:${MINE}\\s+(?:${words})(?!\\p{L})|(?:${words})${THEIR_AGE_OR})`, "giu");
const SONS = relative("sons?|bet(?:a|e|ay|ey|on)|nephews?|bhanj[ae]y?|bhat(?:i|ee)j[ae]y?|بیٹ(?:ا|ے|وں)");
const DAUGHTERS = relative("daughters?|bet(?:i|iyan|iyon)|nieces?|bhanji|bhat(?:i|ee)ji|بیٹ(?:ی|یاں|یوں)");
const MOTHERS = /(?<!\p{L})(?:wife|begum|biwi|bivi|ammi|ami|walida|mother|mom|mum|بیوی|بیگم|امی|والدہ|(?:my\s+sister|(?:sister|be?h[ae]n|baji|بہن)(?=\s+(?:k[ae]y?|کے)\s+(?:liye|liy|lye|لیے|لئے))))(?!\p{L})/giu;
const FATHERS = /(?<!\p{L})(?:husband|shoha?r|shauhar|abbu|abu(?!\s+dhabi)|walid|father|dad|شوہر|ابو|والد|(?:my\s+brother|(?:brother|bhai|بھائی)(?=\s+(?:k[ae]y?|کے)\s+(?:liye|liy|lye|لیے|لئے))))(?!\p{L})/giu;
// "2 saal se", "last 5 years", "1 year warranty": a time, nobody's age.
export const NO_TIME_BEFORE = String.raw`(?<!(?<!\p{L})(?:last|past|pichl\w*|پچھل\p{L}*)\s+)`;
export const NO_TIME_AFTER = String.raw`(?!\s*(?:se|say|pehl\w*|baa?d|after|later|ago|warranty|guarantee|purani?|سے|پہلے|بعد)(?!\p{L}))`;
// "8 saal", "8 years old", "18 months old": a child's age.
const CHILDS_AGE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])${NO_TIME_BEFORE}(?:(?:[1-9]|1[0-6])\s*(?:saal|sal|years?|yrs?|سال)(?:[\s-]+old)?|\d{1,2}\s*(?:months?|mahin\w*|مہین\p{L}*)(?=[\s-]+(?:old|k[aei]y?\s+(?:ba?ch|baby)|ک[ےایو]\s+بچ)))(?!\p{L})${NO_TIME_AFTER}`,
  "giu",
);

// Sizes said in Urdu letters: "ایل سائز", "ایکس ایل", "میڈیم".
const URDU_SIZES = [
  [/(?<!\p{L})(?:ایکس\s*){3}ایل(?!\p{L})/gu, "XXXL"],
  [/(?<!\p{L})(?:ایکس\s*ایکس|ڈبل\s*ایکس)\s*ایل(?!\p{L})/gu, "XXL"],
  [/(?<!\p{L})(?:ایکس\s*ایل|ایکسٹرا\s*لارج)(?!\p{L})/gu, "XL"],
  [/(?<!\p{L})(?:ایل|لارج)(?!\p{L})/gu, "L"],
  [/(?<!\p{L})(?:ایم|میڈیم)(?!\p{L})/gu, "M"],
  [/(?<!\p{L})(?:ایس|سمال|اسمال)(?!\p{L})/gu, "S"],
] as const;
export const latinSizes = (text: string): string => (/[\u0600-\u06FF]/.test(text) ? URDU_SIZES.reduce((read, [said, size]) => read.replace(said, size), text) : text);

// Lowercase, strip accents and punctuation, keep Urdu letters and digits.
export function normalizeText(value: string): string {
  return (
    latinSizes(value)
      // An Arabic keyboard's letters, for the Urdu ones that look the same.
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/ه/g, "ہ")
      // NFKD splits Urdu letters like ئ ؤ آ into base + mark; dropping all marks keeps words whole.
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/(\d)\s*(pc|piece)s?\b/g, "$1piece")
      // The till writes "Lacoste T (Shirt)" and "Blend {hoodie}": brackets don't part words.
      .replace(/[()[\]{}]+/g, " ")
      .replace(/(?<!\p{L})t[\s-]*shirts?/gu, "tshirt")
      .replace(/\bsweat[\s-]*shirts?\b/g, "sweatshirt")
      .replace(/\bco[\s-]?ords?\b/g, "coord")
      // "Jeans pant" is a pair of jeans.
      .replace(/\bjeans?[\s-]+pants?\b/g, "jeans")
      // D&G, H&M: one name.
      .replace(/(?<![\p{L}\p{N}])([a-z])\s*&\s*([a-z])(?![\p{L}\p{N}])/gu, "$1$2")
      // A polo shirt and a track suit are kinds of their own, not a shirt and a suit.
      .replace(/\bpolo[\s-]*shirts?\b/g, "polo")
      .replace(/\btrack[\s-]?suits?\b/g, "tracksuit")
      .replace(/ٹی\s*شرٹ(?:س)?(?!\p{L})/gu, "tshirt")
      .replace(/سویٹ\s*شرٹ(?:س)?(?!\p{L})/gu, "sweatshirt")
      .replace(/ٹریک\s*سوٹ(?:س)?(?!\p{L})/gu, "tracksuit")
      .replace(/off[\s-]?white/g, "offwhite")
      .replace(/navy[\s-]?blue/g, "navyblue")
      .replace(/(?:sky|baby)[\s-]?blue/g, "skyblue")
      // Who it's for: "larkiyon ki shirt", "khawateen ke liye", "8 saal ke bachay ka", "5 saal ke liye".
      .replace(/(?<!\p{L})(?:la[dr]k(?:i|iyo|iyon|iyan|iya|ion|io|yon)|لڑکی|لڑکیوں|لڑکیاں)(?!\p{L})/gu, "girls")
      .replace(/(?<!\p{L})(?:la[dr]k(?:a|e|ay|ey|o|on)|لڑکا|لڑکے|لڑکوں)(?!\p{L})/gu, "boys")
      .replace(/(?<!\p{L})(?:khaw?w?ate+n|khawatin|khatoon|aurat|aura?ton|zanana|خواتین|عورت|عورتوں|زنانہ)(?!\p{L})/gu, "ladies")
      .replace(/(?<!\p{L})(?:mard|mardon|مرد|مردوں|مردانہ)(?!\p{L})/gu, "mens")
      .replace(/(?<!\p{L})(?:bac?ch(?:a|ay|e|ey|i|y|iyo|iyon|ion|iyan|o)|بچہ|بچے|بچی)\s+(?=(?:k[aeio]y?|liye|liy|lye|wal[aeiy]|کے|کی|کا|کو)(?!\p{L}))/gu, "kids ")
      .replace(/(?<!\p{L})بچوں(?!\p{L})/gu, "kids")
      .replace(SONS, "boys")
      .replace(DAUGHTERS, "girls")
      .replace(MOTHERS, "ladies")
      .replace(FATHERS, "mens")
      .replace(CHILDS_AGE, "kids")
      // "baby pink" is a shade, not a kids' item.
      .replace(/baby[\s-]?pink/g, "pink")
      .replace(/(bottle|sea)[\s-]?green/g, "$1green")
      .replace(/multi[\s-]?colou?r/g, "multicolor")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  );
}

// Built after normalizeText exists so Urdu entries are normalized exactly like customer text.
export const STOP_WORDS = new Set(STOP_WORD_LIST.map(normalizeText));

const COLOR_LOOKUP = lookup(COLOR_CONCEPTS);
const CATEGORY_LOOKUP = lookup(CATEGORY_CONCEPTS);
const FABRIC_LOOKUP = lookup(FABRIC_CONCEPTS);

// Every word the shop's vocabulary knows, for reading typos.
export const KNOWN_WORDS: readonly string[] = [...CATEGORY_LOOKUP.keys(), ...COLOR_LOOKUP.keys(), ...FABRIC_LOOKUP.keys()];


export function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  return normalized ? normalized.split(" ") : [];
}

// Light plural/spelling folding for Roman Urdu and English ("kurtas" -> "kurta", "shirtss" -> "shirt").
export function fold(token: string): string {
  return token.replace(/(.)\1+$/, "$1").replace(/(?<=\w{3})(es|s)$/, "");
}

function conceptOf(token: string, table: Map<string, string>): string | undefined {
  return table.get(token) ?? table.get(fold(token));
}

export const colorOf = (token: string) => conceptOf(token, COLOR_LOOKUP);
export const categoryOf = (token: string) => conceptOf(token, CATEGORY_LOOKUP);
export const fabricOf = (token: string) => conceptOf(token, FABRIC_LOOKUP);

export function sameFamily(families: readonly (readonly string[])[], a: string, b: string): boolean {
  return a !== b && families.some((family) => family.includes(a) && family.includes(b));
}

export function isStopWord(token: string): boolean {
  return STOP_WORDS.has(token) || STOP_WORDS.has(fold(token));
}

// The colours that a few words name and nothing else ("available in black"), not "white stripes".
export function coloursSaid(words: string): string[] {
  const telling = tokenize(words).filter((token) => !isStopWord(token));
  const colours = telling.map(colorOf);
  return colours.every((colour) => colour !== undefined) ? colours : [];
}

// Canonical form used for free-text overlap: concepts collapse synonyms, other words are folded.
export function canonicalToken(token: string): string {
  return colorOf(token) ?? categoryOf(token) ?? fabricOf(token) ?? fold(token);
}
