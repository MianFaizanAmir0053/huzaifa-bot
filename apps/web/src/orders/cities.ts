// Which city a parcel goes to, by the words of a message.

// The larger cities, with the ways they are written. A smaller place is read from "City: …", or by the AI.
const CITIES: Record<string, string> = {
  Karachi: "karachi|khi|کراچی", Lahore: "lahore|lhr|lahor|لاہور", Islamabad: "islamabad|isb|اسلام\\s*آباد", Rawalpindi: "rawalpindi|pindi(?!\\s+(?:bh?att?ian|gh?[ea]b))|rwp|راولپنڈی|پنڈی",
  Faisalabad: "faisa?labad|fsd|فیصل\\s*آباد", Multan: "multan|ملتان", Gujranwala: "gujranwala|گوجرانوالہ", Hyderabad: "hyderabad|حیدر\\s*آباد", Peshawar: "peshawar|پشاور", Quetta: "quetta|کوئٹہ",
  Sialkot: "sialkot|سیالکوٹ", Bahawalpur: "bahawalpur|بہاولپور", Sargodha: "sargodha|سرگودھا", Sukkur: "sukkur|سکھر", Larkana: "larkana", Sheikhupura: "shei?khupura|شیخوپورہ",
  "Rahim Yar Khan": "rahim\\s*yar\\s*khan|ryk", Jhang: "jhang", "Dera Ghazi Khan": "dera\\s*ghazi\\s*khan|d\\.?\\s*g\\.?\\s*khan", Gujrat: "gujrat|گجرات", Sahiwal: "sahiwal|ساہیوال", "Wah Cantt": "wah\\s*cantt?",
  Mardan: "mardan|مردان", Kasur: "kasur|قصور", Okara: "okara|اوکاڑہ", Nawabshah: "nawabshah", Chiniot: "chiniot", Hafizabad: "hafizabad", Kohat: "kohat", Muzaffargarh: "mu?zaff?argarh", Khanewal: "khanewal",
  Gojra: "gojra", Bahawalnagar: "bahawalnagar", Abbottabad: "abb?ott?abad|ایبٹ\\s*آباد", Muridke: "muridke", Pakpattan: "pakpattan", Jaranwala: "jaranwala", Daska: "daska", "Mandi Bahauddin": "mandi\\s*baha?u?d?din",
  Khairpur: "khairpur", "Dera Ismail Khan": "dera\\s*ismail\\s*khan|d\\.?\\s*i\\.?\\s*khan", Vehari: "vehari", Nowshera: "nowshera", Wazirabad: "wazirabad", Khushab: "khushab", Charsadda: "charsadda", Swabi: "swabi",
  Chakwal: "chakwal", Mianwali: "mianwali", Jhelum: "jhelum|جہلم", Attock: "attock|اٹک", "Mirpur Khas": "mirpur\\s*khas", Mirpur: "mirpur", Muzaffarabad: "muzaff?arabad", Haripur: "haripur", Mansehra: "mansehra",
  Gilgit: "gilgit", Skardu: "skardu", Bannu: "bannu", Layyah: "layyah", Narowal: "narowal", "Toba Tek Singh": "toba\\s*tek\\s*singh", Burewala: "burewala", Taxila: "taxila", Murree: "murree", Kharian: "kharian",
  Lodhran: "lodhran", Bhakkar: "bhakkar", "Nankana Sahib": "nankana(?:\\s*sahib)?", Sadiqabad: "sadiqabad", Kamoke: "kamoke", Turbat: "turbat", Gwadar: "gwadar", Khuzdar: "khuzdar",
};
// "Multan Road" is in Lahore, and there is a "Quetta Hotel" in every town.
const NAMED_AFTER = String.raw`[\s-]+(?:roads?|rd|chowk|by\s?-?pass|highway|chungi|morr?h?|colony|company|gate|adda|stop|stand|hotel|cafe|restaurant|dhaba|bakery|bakers|sweets|motors|traders|cloth|روڈ|سڑک|چوک|بائی\s*پاس|چونگی|موڑ|کالونی|گیٹ|اڈہ|ہوٹل)(?![\p{L}\p{N}])`;
const CITY_PATTERNS = Object.entries(CITIES).map(([name, written]) => ({ name, pattern: new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${written})(?![\p{L}\p{N}])(?!${NAMED_AFTER})`, "giu") }));
// Does the text name this city? A place that isn't in the list may be one.
export const namesCity = (text: string, city: string): boolean => {
  const known = CITY_PATTERNS.find(({ pattern }) => city.search(pattern) >= 0);
  return known === undefined || text.search(known.pattern) >= 0;
};

// The city a message names, last one first: "Lahore Road, Sheikhupura" is in Sheikhupura.
export function cityIn(text: string): string | undefined {
  let found: { name: string; end: number; length: number } | undefined;
  for (const { name, pattern } of CITY_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      if (!found || end > found.end || (end === found.end && match[0].length > found.length)) found = { name, end, length: match[0].length };
    }
  }
  return found?.name;
}
// "House 5, Gulberg, Lahore" without "Lahore". A town that isn't in the list goes by its name.
export function withoutCity(text: string, city: string): string {
  const pattern = CITY_PATTERNS.find(({ name }) => name === city)?.pattern;
  const left = pattern ? text.replace(pattern, " ") : text.replace(city, " ");
  return left === text ? text : left.replace(/\s+/g, " ").replace(/(?:\s*[,،]\s*)+/g, ", ").replace(/^[\s,]+|[\s,]+$/g, "");
}
// "Lahore, Karachi nahi" means Lahore.
export function cityMeant(text: string): string | undefined {
  const city = cityIn(text);
  if (!city) return undefined;
  const written = CITY_PATTERNS.find(({ name }) => name === city)!.pattern.source;
  const left = text.replace(new RegExp(String.raw`${written}\s+(?:nahi|nhi|nahin|ki\s+jagah|نہیں|کی\s+جگہ)(?!\p{L})|(?<!\p{L})(?:not|instead\s+of)\s+${written}`, "giu"), " ");
  return left === text ? city : cityIn(left);
}
// Is it in the address already, however they wrote it?
export function standsIn(address: string, city: string): boolean {
  const known = CITY_PATTERNS.find(({ pattern }) => city.search(pattern) >= 0);
  return known ? address.search(known.pattern) >= 0 : address.toLowerCase().includes(city.toLowerCase());
}
