// Milestone 1: just enough shell to play neon. Reps live in memory for now.
// Try other phrases or reps with ?id=stretches&rep=3
import { AFFIRMATIONS, COLORS } from './affirmations.js';
import * as neon from './games/neon.js';

const GAMES = { neon };
const REPS_PER_DAY = 3;

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const affirmation = AFFIRMATIONS.find((a) => a.id === params.get('id') && GAMES[a.game])
  ?? AFFIRMATIONS.find((a) => a.id === 'worthy');
const color = COLORS[affirmation.game];
const forcedRep = [1, 2, 3].find((n) => n === Number(params.get('rep')));

let reps = 0;
let session = null; // the running game: { game, counted, started, finished }

document.documentElement.style.setProperty('--color', color);

function showHome() {
  const complete = reps >= REPS_PER_DAY;
  $('begin').textContent = complete ? 'Complete' : 'Begin';
  $('begin').classList.toggle('complete', complete);
  $('dots').setAttribute('aria-label', `${reps} of ${REPS_PER_DAY} done`);
  [...$('dots').children].forEach((dot, i) => dot.classList.toggle('on', i < reps));
  $('game').hidden = true;
  $('home').hidden = false;
}

function startGame() {
  if (session) return;
  $('home').hidden = true;
  $('rep-done').hidden = true;
  $('exit').hidden = false;
  $('game').hidden = false; // visible first, so the game can measure its container

  const counted = reps < REPS_PER_DAY;
  const rep = forcedRep ?? (counted ? reps + 1 : REPS_PER_DAY);
  const current = { counted, started: false, finished: false };
  session = current;
  current.game = GAMES[affirmation.game].start(
    $('stage'),
    { affirmation, rep, color, onFirstInput: () => { current.started = true; } },
    () => finishRep(current),
  );
}

// The game keeps running underneath, so the phrase stays lit until the tap.
function finishRep(current) {
  if (session !== current) return;
  current.finished = true;
  if (current.counted) reps += 1;
  if ($('confirm-exit').open) $('confirm-exit').close();
  $('rep-count').textContent = reps >= REPS_PER_DAY ? 'Complete' : `${reps} of ${REPS_PER_DAY}`;
  $('exit').hidden = true;
  $('rep-done').hidden = false;
}

function endGame() {
  session?.game.destroy();
  session = null;
  showHome();
}

$('begin').addEventListener('click', startGame);
$('rep-done').addEventListener('click', endGame);
$('exit').addEventListener('click', () => {
  if (session?.started) $('confirm-exit').showModal();
  else endGame();
});
$('stay').addEventListener('click', () => $('confirm-exit').close());
$('leave').addEventListener('click', () => {
  $('confirm-exit').close();
  endGame();
});
document.addEventListener('contextmenu', (event) => event.preventDefault());

showHome();
