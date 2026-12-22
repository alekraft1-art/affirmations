import { AFFIRMATIONS, COLORS, textOf } from './affirmations.js';
import { createArmor } from './armor.js';
import {
  REPS_PER_DAY, dayKey, formatDay, isEarned, openDay, pastWeeks, weekDays, weekStart, weekStates, weekToCelebrate,
} from './day.js';
import { exportData, load, parseBackup, save } from './storage.js';
import * as ember from './games/ember.js';
import * as fog from './games/fog.js';
import * as kintsugi from './games/kintsugi.js';
import * as neon from './games/neon.js';
import * as radio from './games/radio.js';
import * as release from './games/release.js';
import * as sunrise from './games/sunrise.js';

const VERSION = '1.0.0'; // keep in step with sw.js; tests check it
const GAMES = { ember, fog, kintsugi, neon, radio, release, sunrise };
const SCREENS = ['home', 'game', 'gallery', 'week', 'settings'];
const $ = (id) => document.getElementById(id);

// Try things out with ?id=letgo&rep=2 or ?now=2026-12-28T02:59. Any of these
// uses separate saved data, so real days are never touched. ?reset clears it.
const params = new URLSearchParams(location.search);
const testing = ['id', 'rep', 'now', 'reset'].some((name) => params.has(name));
const SLOT = testing ? 'affirmations-test' : 'affirmations';
if (params.has('reset')) localStorage.removeItem(SLOT);
const offset = params.has('now') ? new Date(params.get('now')).getTime() - Date.now() : 0;
const today = () => dayKey(new Date(Date.now() + offset));
const forcedRep = [1, 2, 3].find((n) => n === Number(params.get('rep')));

let data = load(SLOT);
let screen = 'home';
let shownDay = null;     // the day the home screen was drawn for
let session = null;      // the running game: { key, rep, counted, started, game }
let ceremony = null;     // the armor animation playing on the home screen

const findAffirmation = (id) => AFFIRMATIONS.find((a) => a.id === id);

function show(name) {
  screen = name;
  for (const id of SCREENS) $(id).hidden = id !== name;
}

function openToday() {
  const key = today();
  const forced = findAffirmation(params.get('id'));
  if (forced && data.days[key]?.id !== forced.id) {
    data.start ??= key;
    data.days[key] = { id: forced.id, game: forced.game, reps: 0 };
  }
  if (openDay(data, key, AFFIRMATIONS)) save(SLOT, data);
  return key;
}

// ---- Home ----

function drawArmor(key, options) {
  $('armor').replaceChildren(createArmor(weekStates(data, weekStart(key), key), options));
}

function showHome() {
  ceremony = null;
  $('home').classList.remove('quiet', 'celebrating');
  $('caption').textContent = '';
  const key = openToday();
  shownDay = key;

  const fullWeek = weekToCelebrate(data, key);
  if (fullWeek) {
    celebrate(fullWeek);
    return;
  }

  const { game, reps } = data.days[key];
  document.documentElement.style.setProperty('--color', COLORS[game]);
  $('date').textContent = formatDay(key);
  $('begin').textContent = reps >= REPS_PER_DAY ? 'Complete' : 'Begin';
  $('begin').classList.toggle('complete', reps >= REPS_PER_DAY);
  $('dots').setAttribute('aria-label', `${reps} of ${REPS_PER_DAY} done`);
  [...$('dots').children].forEach((dot, i) => dot.classList.toggle('on', i < reps));
  drawArmor(key);
  show('home');
  applyUpdate();
}

/** Clears the home screen down to the armor for a few seconds. */
function playCeremony(seconds, skipAfter, onEnd) {
  const current = { skippable: false, end: () => { if (ceremony === current) onEnd(); } };
  ceremony = current;
  $('home').classList.add('quiet');
  show('home');
  setTimeout(() => { current.skippable = true; }, skipAfter * 1000);
  setTimeout(current.end, seconds * 1000);
}

function showEarned(key) {
  $('date').textContent = formatDay(key);
  drawArmor(key, { earning: weekDays(weekStart(key)).indexOf(key) });
  playCeremony(4.2, 2, showHome);
}

function celebrate(start) {
  const lastDay = weekDays(start)[6];
  $('date').textContent = weekRange(start);
  drawArmor(lastDay);
  $('home').classList.add('celebrating');
  $('caption').textContent = 'Week complete.';
  playCeremony(4, 2, () => {
    data.weeks = [...data.weeks.filter((w) => w.start !== start), { start, celebrated: true }];
    save(SLOT, data);
    showHome();
  });
}

// ---- Game ----

function startGame() {
  if (session || ceremony) return;
  const key = openToday();
  const { id, game, reps } = data.days[key];
  const counted = reps < REPS_PER_DAY;
  const current = { key, counted, started: false };
  session = current;
  $('rep-done').hidden = true;
  $('exit').hidden = false;
  document.documentElement.style.setProperty('--color', COLORS[game]);
  show('game'); // visible first, so the game can measure its container
  current.game = GAMES[game].start(
    $('stage'),
    {
      affirmation: findAffirmation(id),
      rep: forcedRep ?? (counted ? reps + 1 : REPS_PER_DAY),
      color: COLORS[game],
      onFirstInput: () => { current.started = true; },
    },
    () => finishRep(current),
  );
}

// Saves right away. The game keeps running underneath, so the phrase stays lit.
function finishRep(current) {
  if (session !== current) return;
  const day = data.days[current.key];
  if (current.counted) {
    day.reps += 1;
    save(SLOT, data);
  }
  if ($('confirm').open) $('confirm').close();
  $('rep-count').textContent = day.reps >= REPS_PER_DAY ? 'Complete' : `${day.reps} of ${REPS_PER_DAY}`;
  $('exit').hidden = true;
  $('rep-done').hidden = false;
}

function endGame() {
  session?.game.destroy();
  session = null;
}

$('begin').addEventListener('click', startGame);
$('rep-done').addEventListener('click', () => {
  if (!session) return;
  const { key, counted } = session;
  endGame();
  if (counted && isEarned(data, key)) showEarned(key);
  else showHome();
});
$('exit').addEventListener('click', async () => {
  const current = session;
  if (current?.started && !await confirm('Leave for now?', 'Leave', 'Stay')) return;
  if (session !== current) return;
  endGame();
  showHome();
});
$('home').addEventListener('click', () => { if (ceremony?.skippable) ceremony.end(); });

function confirm(text, yes, no) {
  const dialog = $('confirm');
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  $('confirm-no').textContent = no;
  $('confirm-no').hidden = !no;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}
$('confirm-yes').addEventListener('click', () => $('confirm').close('yes'));
$('confirm-no').addEventListener('click', () => $('confirm').close('no'));

// ---- Gallery ----

function weekRange(start) {
  const short = { month: 'short', day: 'numeric' };
  return `${formatDay(start, short)} – ${formatDay(weekDays(start)[6], short)}`;
}

function showGallery() {
  const weeks = pastWeeks(data, today());
  $('weeks').replaceChildren(...weeks.map((start) => {
    const button = document.createElement('button');
    button.append(createArmor(weekStates(data, start, today())), weekRange(start));
    button.addEventListener('click', () => showWeek(start));
    return button;
  }));
  if (!weeks.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Each week’s armor will gather here when the week ends.';
    $('weeks').append(empty);
  }
  show('gallery');
}

function showWeek(start) {
  const states = weekStates(data, start, today());
  $('week-title').textContent = weekRange(start);
  $('week-armor').replaceChildren(createArmor(states));
  $('week-days').replaceChildren(...states.map(({ key, status, game }) => {
    const item = document.createElement('li');
    const name = document.createElement('b');
    const text = document.createElement('span');
    const mark = document.createElement('i');
    const affirmation = findAffirmation(data.days[key]?.id);
    name.textContent = formatDay(key, { weekday: 'long' });
    text.textContent = affirmation ? textOf(affirmation) : '';
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', status === 'earned' ? 'Completed' : 'Not completed');
    item.classList.toggle('done', status === 'earned');
    item.style.setProperty('--piece', COLORS[game] ?? '#fff');
    item.append(name, text, mark);
    return item;
  }));
  show('week');
  $('week').scrollTop = 0;
}

$('open-gallery').addEventListener('click', showGallery);
$('open-settings').addEventListener('click', () => show('settings'));
for (const button of document.querySelectorAll('.back')) {
  button.addEventListener('click', () => (button.dataset.to === 'gallery' ? show('gallery') : showHome()));
}

// ---- Settings ----

$('about').textContent = `Affirmations ${VERSION}`;
$('export').addEventListener('click', () => exportData(data, today()));
$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = ''; // so the same file can be picked again
  if (!file) return;
  const backup = parseBackup(await file.text());
  if (!backup) {
    await confirm('That file isn’t an Affirmations backup. Nothing was changed.', 'OK', '');
    return;
  }
  const count = Object.keys(backup.days).length;
  const question = `Replace everything here with this backup of ${count} ${count === 1 ? 'day' : 'days'}?`;
  if (!await confirm(question, 'Replace', 'Cancel')) return;
  data = backup;
  save(SLOT, data);
  showHome();
});

// ---- App lifecycle ----

// iOS can bring the app back days later without reloading it.
function checkDay() {
  if (!document.hidden && screen === 'home' && !ceremony && today() !== shownDay) showHome();
}
document.addEventListener('visibilitychange', checkDay);
setInterval(checkDay, 30000);
document.addEventListener('contextmenu', (event) => event.preventDefault());

// Works offline once installed. A new version takes over only on the home
// screen, so it can never interrupt a game.
let registration = null;
let updating = false;

function applyUpdate() {
  if (!registration?.waiting || updating) return;
  updating = true;
  registration.waiting.postMessage('activate');
}

async function startServiceWorker() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!('serviceWorker' in navigator) || (local && !params.has('sw'))) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating && !session) location.reload();
  });
  registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const check = () => { if (screen === 'home' && !ceremony) applyUpdate(); };
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', () => { if (navigator.serviceWorker.controller) check(); });
  });
  check();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) registration.update().catch(() => {});
  });
}

showHome();
startServiceWorker().catch((error) => console.warn('Offline support unavailable', error));
navigator.storage?.persist?.();
