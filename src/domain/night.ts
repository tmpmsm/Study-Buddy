// A "night" runs until 4am local time. Nights are identified by a YYYY-MM-DD key.

const NIGHT_ENDS_AT_HOUR = 4;
const MS_PER_DAY = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Keys are calendar dates, so all arithmetic on them is done in UTC, where
// every day is 24 hours and clock changes can't shift a date.
function toUtc(night: string): number {
  const [year, month, day] = night.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The night `d` belongs to: the previous date before 4am on the local clock. */
export function nightKey(d: Date): string {
  // Read the wall clock rather than subtracting 4 hours of elapsed time, which
  // would move the boundary by an hour on clock-change nights.
  const date = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return fromUtc(d.getHours() < NIGHT_ENDS_AT_HOUR ? date - MS_PER_DAY : date);
}

export function addNights(night: string, n: number): string {
  return fromUtc(toUtc(night) + n * MS_PER_DAY);
}

/** Number of nights from `a` to `b` (b − a). */
export function nightsBetween(a: string, b: string): number {
  return (toUtc(b) - toUtc(a)) / MS_PER_DAY;
}

/** "Tonight", "Last night", a weekday within the past week, otherwise "1 Dec". */
export function nightLabel(night: string, today: string): string {
  const ago = nightsBetween(night, today);
  if (ago === 0) return 'Tonight';
  if (ago === 1) return 'Last night';

  const date = new Date(toUtc(night));
  if (ago > 1 && ago < 7) return WEEKDAYS[date.getUTCDay()];
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function monthKey(night: string): string {
  return night.slice(0, 7);
}
