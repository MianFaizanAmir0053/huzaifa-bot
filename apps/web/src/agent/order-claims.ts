// The model never takes an order: the system does (orders/desk.ts), or the team in the chat. A reply of the model saying
// that one went through would mislead the customer, so the agent rejects it (agent.ts).

// Claims that an order went through: "order" near a done-word in either order ("Your order has been
// successfully placed", "order lag gaya hai", "Done! Aapka order confirm hai", "I've placed your order",
// "آپ کا آرڈر لگ گیا ہے"). Future and conditional sentences ("will be placed once you confirm") are not claims.
const DONE_WORD = String.raw`(?:placed|booked|confirmed|received|completed?|done|noted|registered|taken|ho\s*gay[ai]|hogay[ai]|ho\s*gya|ho\s*chuk[ai]|lag\s*gay[ai]|lag\s*gya|lg\s*gya|kar\s*d(?:iy|i)a|kr\s*d(?:iy|i)a|kard(?:iy|i)a|(?:note\s+)?(?:kar|kr|le)\s+l(?:iy|i|y)?[ai]|confirm\s+(?:hai|ha|he))`;
const PLACED_CLAIM = new RegExp(
  String.raw`\border\b(?:\W+[\p{L}\p{N}]+){0,4}?\W+${DONE_WORD}(?![\p{L}])` +
    String.raw`|\b(?:placed|booked|confirmed|received|noted|taken)\s+(?:down\s+)?(?:your|the|aap\s*ka|apka)\s+order\b` +
    String.raw`|\b(?:done|confirmed|booked)\b[^.!?]{0,20}\border\b` +
    String.raw`|آرڈر(?:\s+\S+){0,3}?\s*(?:لگ\s*گیا|ہو\s*گیا|ہو\s*چکا|بک\s*ہو|کنفرم\s*ہو|کنفرم\s*ہے|مل\s*گیا)`,
  "iu",
);
const FUTURE_OR_CONDITION = /\b(?:will|would|once|after|when|if|jab|agar|phir|jaise\s+hi)\b|\bjaye?\s*g[ai]\b|\bho\s+jaye?\s*g[ai]\b|\bkarein\s+g[ae]\b|\?\s*$|جائے\s*گا|جب|اگر/iu;

const says = (messages: readonly string[], claim: (sentence: string) => boolean): boolean => messages.some((message) => message.split(/(?<=[.!?۔\n])\s*/).some(claim));

// `settled`: the number of an order that the team has confirmed or sent. Of that one it is true, when the reply names it.
export const claimsOrderPlaced = (messages: readonly string[], settled?: string): boolean =>
  says(messages, (sentence) => PLACED_CLAIM.test(sentence) && !FUTURE_OR_CONDITION.test(sentence) && !(settled && new RegExp(`#${settled}(?!\\d)`).test(sentence)));

// "Here is our bank account 👇", and nothing below it: the account comes from the system, with the total of an order.
const ACCOUNT = String.raw`(?:accounts?|iban|bank\s+details?|payment\s+details?|easy\s*paisa|jazz\s*cash|اکاؤنٹ)`;
const HERE = String.raw`(?:here(?:'s|\s+is|\s+are|\s+you\s+go)?|below|neeche|nee?chay|ye\s+(?:hai|hain|raha|rahe|rahi|lein|len)|yeh\s+(?:hai|hain|raha|rahe|rahi)|یہ\s*(?:ہے|ہیں|رہا|رہے|لیں)|نیچے|👇|⬇️?)`;
const SENDS = String.raw`(?:(?:i'?m\s+)?sending|(?:i'?ll|i\s+will|let\s+me)\s+(?:send|share)|bhej\s+(?:raha|rahi|rahe|deta|deti|dete|diya|diye|di)|بھیج\s*(?:رہا|رہی|رہے|دیتا|دیتی|دیا))`;
const GIVES_ACCOUNT = new RegExp(String.raw`(?<!\p{L})${HERE}[^.!?۔\n]{0,60}?(?<!\p{L})${ACCOUNT}|(?<!\p{L})${ACCOUNT}(?!\p{L})[^.!?۔\n]{0,60}?(?<!\p{L})(?:${HERE}|${SENDS})|(?<!\p{L})${SENDS}[^.!?۔\n]{0,40}?${ACCOUNT}`, "iu");
export const promisesAccount = (messages: readonly string[]): boolean => says(messages, (sentence) => GIVES_ACCOUNT.test(sentence) && !/\?\s*$|(?<!\p{L})(?:once|after|when|if|jab|agar|phir|ke\s+baad|then)(?!\p{L})/iu.test(sentence));
