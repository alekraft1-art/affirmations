// Date, rotation and armor rules. Nothing here reads the clock or storage, so
// all of it can be tested. A day is a "YYYY-MM-DD" key.

export const REPS_PER_DAY = 3;
const DAY_STARTS_AT = 3; // 3am, local time
const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');

/** The day a moment belongs to. Before 3am counts as the previous day. */
export function dayKey(now) {
  // Reading the local hour, not subtracting 3 hours, keeps this right when the clocks change.
  const back = now.getHours() < DAY_STARTS_AT ? 1 : 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Keys are handled as UTC dates, where every day is exactly 24 hours.
const toDate = (key) => new Date(`${key}T00:00:00Z`);
export const addDays = (key, n) => new Date(toDate(key).getTime() + n * DAY_MS).toISOString().slice(0, 10);
/** The Monday that starts this day's week. */
export const weekStart = (key) => addDays(key, -((toDate(key).getUTCDay() + 6) % 7));
export const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

export const formatDay = (key, options = { weekday: 'long', month: 'short', day: 'numeric' }) => (
  toDate(key).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' }));

export function shuffledBag(ids, lastId, random = Math.random) {
  const bag = [...ids];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  if (bag.length > 1 && bag[0] === lastId) bag.push(bag.shift());
  return bag;
}

/** Gives the day an affirmation if it has none. Returns true if data changed. */
export function openDay(data, key, affirmations, random = Math.random) {
  if (!data.start || key < data.start) data.start = key;
  if (affirmations.some((a) => a.id === data.days[key]?.id)) return false;
  // Skip ids that have since been removed from the list.
  data.bag = data.bag.filter((id) => affirmations.some((a) => a.id === id));
  if (!data.bag.length) data.bag = shuffledBag(affirmations.map((a) => a.id), data.lastId, random);
  const id = data.bag.shift();
  data.lastId = id;
  data.days[key] = { id, game: affirmations.find((a) => a.id === id).game, reps: 0 };
  return true;
}

export const isEarned = (data, key) => (data.days[key]?.reps ?? 0) >= REPS_PER_DAY;

/** Seven { key, status, game }: earned, today, future, missed, or blank (before the first day). */
export function weekStates(data, start, today) {
  return weekDays(start).map((key) => {
    let status = 'missed';
    if (isEarned(data, key)) status = 'earned';
    else if (key === today) status = 'today';
    else if (key > today) status = 'future';
    else if (key < data.start) status = 'blank';
    return { key, status, game: data.days[key]?.game };
  });
}

/** Past weeks with at least one opened day, newest first. */
export function pastWeeks(data, today) {
  const current = weekStart(today);
  return [...new Set(Object.keys(data.days).map(weekStart))].filter((w) => w < current).sort().reverse();
}

/** The latest full week that hasn't had its celebration, if any. */
export function weekToCelebrate(data, today) {
  return pastWeeks(data, today).find((start) => (
    weekDays(start).every((key) => isEarned(data, key))
    && !data.weeks.some((w) => w.start === start && w.celebrated)));
}
