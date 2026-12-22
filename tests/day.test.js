import test from 'node:test';
import assert from 'node:assert/strict';
import { AFFIRMATIONS } from '../js/affirmations.js';
import * as day from '../js/day.js';
import { emptyData, parseBackup, validate } from '../js/storage.js';

process.env.TZ = 'America/New_York';
const complete = (data, keys) => keys.forEach((key) => { data.days[key] = { id: 'worthy', game: 'neon', reps: 3 }; });

test('the day changes at 3am', () => {
  assert.equal(day.dayKey(new Date(2026, 11, 28, 2, 59)), '2026-12-27');
  assert.equal(day.dayKey(new Date(2026, 11, 28, 3, 0)), '2026-12-28');
  assert.equal(day.dayKey(new Date(2027, 0, 1, 1, 0)), '2026-12-31');
});

test('the day still changes at 3am when the clocks change', () => {
  assert.equal(day.dayKey(new Date(2026, 2, 8, 3, 0)), '2026-03-08');
  assert.equal(day.dayKey(new Date(2026, 10, 1, 2, 59)), '2026-10-31');
  assert.equal(day.dayKey(new Date(2026, 10, 1, 3, 0)), '2026-11-01');
});

test('weeks run Monday to Sunday', () => {
  assert.equal(day.weekStart('2026-12-21'), '2026-12-21');
  assert.equal(day.weekStart('2026-12-27'), '2026-12-21');
  assert.equal(day.weekStart('2027-01-01'), '2026-12-28');
});

test('every affirmation appears once per bag, never twice in a row', () => {
  const data = emptyData();
  let key = '2026-01-01';
  let previous = null;
  for (let bag = 0; bag < 200; bag++) {
    const seen = new Set();
    for (let i = 0; i < AFFIRMATIONS.length; i++, key = day.addDays(key, 1)) {
      day.openDay(data, key, AFFIRMATIONS);
      const { id } = data.days[key];
      assert.notEqual(id, previous);
      seen.add(id);
      previous = id;
    }
    assert.equal(seen.size, AFFIRMATIONS.length);
  }
});

test('reopening a day keeps its affirmation', () => {
  const data = emptyData();
  assert.equal(day.openDay(data, '2026-12-22', AFFIRMATIONS), true);
  const before = structuredClone(data);
  assert.equal(day.openDay(data, '2026-12-22', AFFIRMATIONS), false);
  assert.deepEqual(data, before);
});

test('piece states, including days before the first one', () => {
  const data = { ...emptyData(), start: '2026-12-22' };
  complete(data, ['2026-12-22']);
  data.days['2026-12-23'] = { id: 'love', game: 'fog', reps: 2 };
  assert.deepEqual(
    day.weekStates(data, '2026-12-21', '2026-12-25').map((s) => s.status),
    ['blank', 'earned', 'missed', 'missed', 'today', 'future', 'future'],
  );
});

test('only a full, finished week is celebrated, once', () => {
  const data = { ...emptyData(), start: '2026-12-14' };
  complete(data, day.weekDays('2026-12-14'));
  assert.equal(day.weekToCelebrate(data, '2026-12-20'), undefined);
  assert.equal(day.weekToCelebrate(data, '2026-12-21'), '2026-12-14');
  data.weeks = [{ start: '2026-12-14', celebrated: true }];
  assert.equal(day.weekToCelebrate(data, '2026-12-21'), undefined);
  data.weeks = [];
  data.days['2026-12-16'].reps = 2;
  assert.equal(day.weekToCelebrate(data, '2026-12-21'), undefined);
});

test('backups survive a round trip and bad files are refused', () => {
  const data = emptyData();
  day.openDay(data, '2026-12-22', AFFIRMATIONS);
  assert.deepEqual(parseBackup(JSON.stringify(data)), data);
  for (const bad of ['', 'nope', 'null', '[]', '{}', '{"version":2,"days":{},"bag":[],"weeks":[]}']) {
    assert.equal(parseBackup(bad), null);
  }
  assert.equal(validate({ ...data, days: { '2026-12-22': { id: 'love', game: 'fog', reps: 9 } } }), null);
});
