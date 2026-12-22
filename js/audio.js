// All sound goes through here. Games never check the sound setting:
// muting turns down the master volume.

const VOLUME = 0.5;
let ctx = null;
let master = null;
let noise = null;
let muted = false;

function init() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (ctx || !AudioCtx) return;
  ctx = new AudioCtx();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOLUME;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

// iOS only allows audio after a touch ends, and stops it again after calls or
// locking, so these listeners stay for the life of the app.
function unlock() {
  init();
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const type of ['pointerup', 'touchend', 'click']) {
  window.addEventListener(type, unlock, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
});

export function setMuted(value) {
  muted = value;
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : VOLUME, ctx.currentTime, 0.02);
}

const ready = () => ctx && ctx.state === 'running';

function noiseBurst({ type, freq, q = 1, gain, length }) {
  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, now);
  env.gain.exponentialRampToValueAtTime(0.0001, now + length);
  source.connect(filter).connect(env).connect(master);
  source.start(now, Math.random() * 0.8, length);
}

/** The switch: a sharp tick with a little body under it. */
export function click() {
  if (!ready()) return;
  noiseBurst({ type: 'highpass', freq: 2400, gain: 0.35, length: 0.018 });
  noiseBurst({ type: 'bandpass', freq: 420, q: 2, gain: 0.5, length: 0.04 });
}

let lastCrackle = 0;
/** An electrical crackle; at most one every 80ms. */
export function crackle(strength = 1) {
  if (!ready() || ctx.currentTime - lastCrackle < 0.08) return;
  lastCrackle = ctx.currentTime;
  noiseBurst({
    type: 'bandpass',
    freq: 1400 + Math.random() * 3200,
    q: 3,
    gain: 0.3 * strength,
    length: 0.03 + Math.random() * 0.06,
  });
}

/** A steady transformer hum. Returns a function that fades it out. */
export function hum() {
  if (!ready()) return () => {};
  const out = ctx.createGain();
  out.gain.value = 0;
  out.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 1.5);
  out.connect(master);
  // Phone speakers lose anything near 60Hz, so the audible part is harmonics.
  const oscillators = [[120, 0.6], [240, 0.35], [360, 0.18], [480.7, 0.07]].map(([freq, level]) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(out);
    osc.start();
    return osc;
  });
  return () => {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    oscillators.forEach((osc) => osc.stop(ctx.currentTime + 0.8));
  };
}
