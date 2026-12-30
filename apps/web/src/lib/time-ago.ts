const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric" });
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" });
// "28 Dec, 5:05 pm" in Pakistan, with the year when it isn't this one: as a bank writes it.
export function moment(iso: string, now = new Date()): string {
  const [day, month, year] = DAY.format(new Date(iso)).split(" ");
  const time = TIME.format(new Date(iso)).toLowerCase().replace(/\s/g, " ");
  return `${day} ${month}${DAY.format(now).endsWith(` ${year}`) ? "" : ` ${year}`}, ${time}`;
}

// "just now", "5 min ago", "3 h ago", "4 days ago".
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}
