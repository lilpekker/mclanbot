const SECOND = 1_000;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 604_800_000;

/** Turkce ve Ingilizce kisaltmalarla sure cozumleme. Birim yoksa dakika. */
const UNIT_MS = {
  s: SECOND,
  sn: SECOND,
  sec: SECOND,
  m: MINUTE,
  dk: MINUTE,
  min: MINUTE,
  h: HOUR,
  sa: HOUR,
  saat: HOUR,
  d: DAY,
  g: DAY,
  gun: DAY,
  w: WEEK,
  hf: WEEK,
  hafta: WEEK,
};

export const MAX_TIMEOUT_MS = 28 * DAY;

export function parseDuration(input) {
  const raw = input.trim().toLowerCase();
  const match = /^(\d+)\s*([a-zçğıöşü]*)$/.exec(raw);
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const unit = match[2] || 'dk';
  const multiplier = UNIT_MS[unit];
  if (!multiplier) return null;

  return amount * multiplier;
}

/** "1 gun 2 saat 3 dakika" bicimi. */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0 dakika';
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  const seconds = Math.floor((ms % MINUTE) / SECOND);
  const parts = [];
  if (days) parts.push(`${days} gun`);
  if (hours) parts.push(`${hours} saat`);
  if (minutes) parts.push(`${minutes} dakika`);
  if (seconds && parts.length === 0) parts.push(`${seconds} saniye`);
  return parts.join(' ');
}

/** "3g 4sa 12dk" bicimi, tablolar icin. */
export function formatDurationShort(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0dk';
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  const parts = [];
  if (days) parts.push(`${days}g`);
  if (hours) parts.push(`${hours}sa`);
  if (parts.length < 2 && minutes) parts.push(`${minutes}dk`);
  return parts.length ? parts.join(' ') : `${Math.max(1, Math.floor(ms / SECOND))}sn`;
}

/** Discord zaman damgasi. */
export function timestamp(ms, style = 'f') {
  return `<t:${Math.floor(ms / SECOND)}:${style}>`;
}
