// Phone numbers as the shop writes and stores them: digits with the country code, shown the Pakistani way.

// Digits with country code (923001234567), or null when it isn't a usable mobile number.
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-().]/g, "");
  const pakistan = compact.match(/^(?:\+|00)?92(3\d{9})$/) ?? compact.match(/^0?(3\d{9})$/);
  if (pakistan) return `92${pakistan[1]}`;
  // Other countries only with an explicit international prefix, so a mistyped local number isn't accepted.
  const international = compact.match(/^(?:\+|00)([1-9]\d{9,14})$/);
  return international ? international[1]! : null;
}

export function formatPhone(digits: string): string {
  return /^923\d{9}$/.test(digits) ? `0${digits.slice(2, 5)} ${digits.slice(5)}` : `+${digits}`;
}
