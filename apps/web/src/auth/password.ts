// The owner's password rules, shared by the account page's form (in the browser) and its action (on the server).
// The admin has no roles any more: only the owner signs in (see admin.ts).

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
