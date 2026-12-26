// The bot never takes orders: the team confirms every sale in the chat. A reply saying an order went through
// would mislead the customer, so the agent rejects it (agent.ts).

// Claims that an order went through: "order" near a done-word in either order ("Your order has been
// successfully placed", "order lag gaya hai", "Done! Aapka order confirm hai", "I've placed your order",
// "آپ کا آرڈر لگ گیا ہے"). Future and conditional sentences ("will be placed once you confirm") are not claims.
const DONE_WORD = String.raw`(?:placed|booked|confirmed|received|completed?|done|ho\s*gay[ai]|hogay[ai]|ho\s*gya|ho\s*chuk[ai]|lag\s*gay[ai]|lag\s*gya|lg\s*gya|kar\s*d(?:iy|i)a|kr\s*d(?:iy|i)a|kard(?:iy|i)a|note\s+kar\s+liya|confirm\s+(?:hai|ha|he))`;
const PLACED_CLAIM = new RegExp(
  String.raw`\border\b(?:\W+[\p{L}\p{N}]+){0,4}?\W+${DONE_WORD}(?![\p{L}])` +
    String.raw`|\b(?:placed|booked|confirmed|received)\s+(?:your|the|aap\s*ka|apka)\s+order\b` +
    String.raw`|\b(?:done|confirmed|booked)\b[^.!?]{0,20}\border\b` +
    String.raw`|آرڈر(?:\s+\S+){0,3}?\s*(?:لگ\s*گیا|ہو\s*گیا|ہو\s*چکا|بک\s*ہو|کنفرم\s*ہو|کنفرم\s*ہے|مل\s*گیا)`,
  "iu",
);
const FUTURE_OR_CONDITION = /\b(?:will|would|once|after|when|if|jab|agar|phir|jaise\s+hi)\b|\bjaye?\s*g[ai]\b|\bho\s+jaye?\s*g[ai]\b|\bkarein\s+g[ae]\b|\?\s*$|جائے\s*گا|جب|اگر/iu;

export function claimsOrderPlaced(messages: readonly string[]): boolean {
  return messages.some((message) =>
    message
      .split(/(?<=[.!?۔\n])\s*/)
      .some((sentence) => PLACED_CLAIM.test(sentence) && !FUTURE_OR_CONDITION.test(sentence)),
  );
}
