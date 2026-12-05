// Who can do what in the admin. The owner can do everything; staff look after product photos and orders. The
// database enforces the same split (see ROLES_MIGRATION); this decides what the admin shows and lets through.

export type AdminRole = "owner" | "staff";
// The parts of the admin staff may use. A page or action that names none of them is the owner's alone.
export type StaffArea = "orders" | "photos";

export const ROLES_MIGRATION = "202612050005_staff_roles.sql";
// Where staff land, and where they're sent from a page that's the owner's.
export const STAFF_HOME = "/admin/orders";
export const ROLE_LABELS: Record<AdminRole, string> = { owner: "Owner", staff: "Staff" };

export function parseRole(value: unknown): AdminRole | null {
  return value === "owner" || value === "staff" ? value : null;
}

// Whether someone with this role may use a page or action for the given area (none: the owner's alone).
export function canUse(role: AdminRole, area?: StaffArea): boolean {
  return role === "owner" || area !== undefined;
}

// A password for a new staff account, or after a reset: three groups of four characters that are hard to mix up
// when read out (no 0/o, 1/l/i). It starts with a capital and ends with a digit, so it passes Supabase's strictest
// password rule too. About 57 bits, for the first sign-in; they can change it afterwards.
const CAPITALS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const DIGITS = "23456789";

// One character, every one equally likely: bytes past the last whole multiple of the alphabet's size are skipped.
function pick(alphabet: string, nextByte: () => number): string {
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  for (;;) {
    const byte = nextByte();
    if (byte < limit) return alphabet[byte % alphabet.length]!;
  }
}

export function temporaryPassword(randomBytes: (count: number) => Uint8Array = (count) => crypto.getRandomValues(new Uint8Array(count))): string {
  let buffer: Uint8Array = new Uint8Array(0);
  let index = 0;
  const nextByte = () => {
    if (index >= buffer.length) {
      buffer = randomBytes(32);
      index = 0;
    }
    return buffer[index++]!;
  };
  const chars = [pick(CAPITALS, nextByte), ...Array.from({ length: 10 }, () => pick(ALPHABET, nextByte)), pick(DIGITS, nextByte)];
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8).join("")}`;
}

export const PASSWORD_MIN = 10;
// Supabase Auth hashes with bcrypt, which reads only the first 72 bytes.
export const PASSWORD_MAX = 72;

// What's wrong with a new password, or null when it's fine.
export function newPasswordProblem(password: string, confirm: string, email: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (password.trim() !== password) return "Don't start or end it with a space.";
  if (password.toLowerCase() === email.trim().toLowerCase()) return "Don't use your email address as the password.";
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}
