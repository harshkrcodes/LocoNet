// Backend sends LocalDateTime (no zone). Assumed to be server-UTC; flip if your server runs in local time.
const ASSUME_SERVER_UTC = true;

export function parseServerDate(value) {
  if (!value) return null;
  if (Array.isArray(value)) {
    const [y, mo, d, h = 0, mi = 0, s = 0] = value;
    return ASSUME_SERVER_UTC
      ? new Date(Date.UTC(y, mo - 1, d, h, mi, s))
      : new Date(y, mo - 1, d, h, mi, s);
  }
  const str = String(value);
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(str);
  const date = new Date(ASSUME_SERVER_UTC && !hasZone ? `${str}Z` : str);
  return Number.isNaN(date.getTime()) ? null : date;
}

const ts = (m) => parseServerDate(m.timestamp)?.getTime() ?? 0;

export const sortByTime = (list) => [...list].sort((a, b) => ts(a) - ts(b));

export function mergeById(a, b) {
  const map = new Map();
  [...a, ...b].forEach((m) => map.set(m.id, m));
  return sortByTime([...map.values()]);
}

export function formatTime(value) {
  const d = parseServerDate(value);
  return d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}

/** DD/MM/YYYY in the viewer's local time zone. */
export function formatDate(value) {
  const d = parseServerDate(value);
  if (!d) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function timeAgo(value) {
  const d = parseServerDate(value);
  if (!d) return '';
  const secs = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (secs < 60) return 'just now';
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

// ---- Date separators (chat) ----
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local calendar-day key, e.g. "2026-10-28" (month is 0-based, only used for equality). */
export function dayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** "Today" | "Yesterday" | "28 Nov 2026" */
export function dateLabel(date) {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const key = dayKey(date);
  if (key === dayKey(today)) return 'Today';
  if (key === dayKey(yesterday)) return 'Yesterday';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
