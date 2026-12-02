export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

const pad = (n: number) => String(n).padStart(2, '0');

/** Local yyyy-mm-dd. */
export const isoDate = (d: Date | number): string => {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

export const parseDate = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const DAY = 86_400_000;

/** Whole days between two local dates (b − a), DST-safe. */
export const daysBetween = (a: Date, b: Date): number =>
  Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      DAY,
  );

export const addDays = (d: Date, n: number): Date => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** Monday of the week containing `d`, as yyyy-mm-dd. */
export const weekKey = (d: Date | number): string => {
  const x = new Date(d);
  const dow = (x.getDay() + 6) % 7; // Mon = 0
  return isoDate(addDays(x, -dow));
};

export const fmtDate = (d: Date | number, opts?: Intl.DateTimeFormatOptions) =>
  new Date(d).toLocaleDateString(undefined, opts ?? { day: 'numeric', month: 'short' });

export const fmtWeekday = (d: Date | number) =>
  new Date(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** kg → tonnes with 2 decimals, trimmed. */
export const tons = (kg: number, digits = 2) => (kg / 1000).toFixed(digits);

export const num = (n: number, digits = 1) =>
  Number.isFinite(n) ? (Math.round(n * 10 ** digits) / 10 ** digits).toString() : '—';

export const fmtDuration = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

export const roundTo = (value: number, step: number) =>
  step > 0 ? Math.round(value / step) * step : value;

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
