// Everything is saved on the phone as one JSON object.

const VERSION = 1;
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isKey = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isId = (v) => typeof v === 'string' && v.length > 0;

export const emptyData = () => ({ version: VERSION, start: null, bag: [], lastId: null, days: {}, weeks: [] });

/** Returns a clean copy, or null if this isn't data we can use. */
export function validate(data) {
  if (!isObject(data) || data.version !== VERSION || !isObject(data.days)) return null;
  if (!Array.isArray(data.bag) || !data.bag.every(isId) || !Array.isArray(data.weeks)) return null;
  const days = {};
  for (const [key, day] of Object.entries(data.days)) {
    if (!isKey(key) || !isObject(day) || !isId(day.id) || !isId(day.game)) return null;
    if (!Number.isInteger(day.reps) || day.reps < 0 || day.reps > 3) return null;
    days[key] = { id: day.id, game: day.game, reps: day.reps };
  }
  if (!data.weeks.every((w) => isObject(w) && isKey(w.start))) return null;
  return {
    version: VERSION,
    start: isKey(data.start) ? data.start : Object.keys(days).sort()[0] ?? null,
    bag: [...data.bag],
    lastId: isId(data.lastId) ? data.lastId : null,
    days,
    weeks: data.weeks.map((w) => ({ start: w.start, celebrated: Boolean(w.celebrated) })),
  };
}

export function parseBackup(text) {
  try {
    return validate(JSON.parse(text));
  } catch {
    return null;
  }
}

export function load(slot) {
  const saved = localStorage.getItem(slot);
  if (!saved) return emptyData();
  const data = parseBackup(saved);
  // Never overwrite something unreadable without keeping a copy.
  if (!data) localStorage.setItem(`${slot}-unreadable`, saved);
  return data ?? emptyData();
}

export function save(slot, data) {
  try {
    localStorage.setItem(slot, JSON.stringify(data));
  } catch (error) {
    console.error('Could not save', error);
  }
}

/** Offers the backup through the share sheet, or as a download where there isn't one. */
export async function exportData(data, day) {
  const file = new File([JSON.stringify(data, null, 2)], `affirmations-backup-${day}.json`, { type: 'application/json' });
  const touch = navigator.maxTouchPoints > 0;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // closed the sheet
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
