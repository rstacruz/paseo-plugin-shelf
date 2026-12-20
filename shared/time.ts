const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Compact relative time for row metadata: just now, 30m, 2h, 2d, or a short date. */
export function formatRelativeTime(timestamp: string, now: number = Date.now()) {
  const time = Date.parse(timestamp);
  if (Number.isNaN(time)) return null;
  const elapsed = Math.max(0, now - time);
  if (elapsed < MINUTE_MS) return "just now";
  const minutes = Math.floor(elapsed / MINUTE_MS);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(elapsed / HOUR_MS);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(elapsed / DAY_MS);
  if (days < 7) return `${days}d`;
  const date = new Date(time);
  const current = new Date(now);
  const month = MONTHS[date.getMonth()] ?? "";
  const day = date.getDate();
  if (date.getFullYear() === current.getFullYear()) return `${month} ${day}`;
  return `${month} ${day}, ${date.getFullYear()}`;
}
