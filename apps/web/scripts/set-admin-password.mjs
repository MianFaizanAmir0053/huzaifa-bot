// Sets a new password for the owner's sign-in (ADMIN_EMAIL) on the online database, for when the old one is forgotten.
// Usage, from anywhere:  node apps/web/scripts/set-admin-password.mjs
// You type the password here. It goes only to Supabase Auth and is never shown or written to disk.
import { readFileSync } from "node:fs";

// The same limits as src/auth/password.ts.
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 72;

function loadEnv(file) {
  const lines = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split(/\r?\n/);
  return Object.fromEntries(lines.filter((line) => /^[A-Z_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
}

const env = { ...loadEnv(".env.local"), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
const email = env.ADMIN_EMAIL?.trim().toLowerCase();
if (!url || !serviceKey || !email) throw new Error("NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ADMIN_EMAIL are required.");

async function call(path, { key = serviceKey, token = key, ...init } = {}) {
  const response = await fetch(`${url}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, apikey: key, "content-type": "application/json" } });
  const text = await response.text();
  return { ok: response.ok, status: response.status, body: text ? JSON.parse(text) : null };
}

async function findUser() {
  for (let page = 1; page <= 20; page += 1) {
    const { ok, status, body } = await call(`/auth/v1/admin/users?page=${page}&per_page=100`);
    if (!ok) throw new Error(`Supabase refused to look up the sign-in (${status}).`);
    const match = body.users.find((user) => user.email?.toLowerCase() === email);
    if (match || body.users.length < 100) return match;
  }
}

function stop(message) {
  console.log(`\n${message} Nothing was changed.`);
  process.exit(1);
}

const { stdin, stdout } = process;
let piped;

// Shows a star for each character, so the password never stands on the screen.
function ask(label) {
  stdout.write(label);
  if (!stdin.isTTY) {
    piped ??= readFileSync(0, "utf8").split(/\r?\n/);
    stdout.write("\n");
    return Promise.resolve(piped.shift() ?? "");
  }
  return new Promise((resolve) => {
    let typed = "";
    const onData = (chunk) => {
      // Arrow keys and paste marks arrive as escape codes and are no part of a password.
      for (const key of chunk.replace(/\u001b(?:\[[0-9;]*[A-Za-z~]|O[A-Za-z])/g, "")) {
        if (key === "\u0003") {
          stdin.setRawMode(false);
          stop("Stopped.");
        } else if (key === "\r" || key === "\n") {
          stdin.off("data", onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write("\n");
          resolve(typed);
          return;
        } else if (key === "\b" || key === "\u007f") {
          if (typed) stdout.write("\b \b");
          typed = Array.from(typed).slice(0, -1).join("");
        } else if (key >= " ") {
          typed += key;
          stdout.write("*");
        }
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
    stdin.resume();
  });
}

const user = await findUser();
if (!user) stop(`There is no sign-in for ${email}. Create it with create-admin.mjs.`);

console.log(`New password for ${email}, at least ${PASSWORD_MIN} characters. You see a star for each one.\n`);
const password = await ask("New password:  ");
if (password.length < PASSWORD_MIN) stop(`That is too short: use at least ${PASSWORD_MIN} characters.`);
if (new TextEncoder().encode(password).length > PASSWORD_MAX) stop(`That is too long: use at most ${PASSWORD_MAX} characters.`);
if (password.trim() !== password) stop("Don't start or end it with a space.");
if (password.toLowerCase() === email) stop("Don't use your email address as the password.");
if ((await ask("Same one again: ")) !== password) stop("The two are not the same.");

const change = await call(`/auth/v1/admin/users/${user.id}`, { method: "PUT", body: JSON.stringify({ password }) });
if (!change.ok) stop(`Supabase refused it (${change.status}): ${change.body?.msg ?? change.body?.message ?? "no reason given"}.`);

const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const signIn = await call("/auth/v1/token?grant_type=password", { key, method: "POST", body: JSON.stringify({ email, password }) });
if (!signIn.ok) throw new Error(`The password was changed, but a test sign-in failed (${signIn.status}).`);
await call("/auth/v1/logout?scope=local", { key, token: signIn.body.access_token, method: "POST" });
console.log(`\nDone, and tested. Sign in on your website under /login with ${email} and the new password.`);
