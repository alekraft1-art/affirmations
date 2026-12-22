import {
  ROUNDED, clamp, createCanvas, createFinale, createGlowText, createStage, drawGlowText,
  drawLight, layoutPhrase, lerp, random, smooth, trackPointer,
} from './common.js';

// Index is rep - 1, all as shares of the band. near is how close to each target
// the needle starts, or null for anywhere.
const REPS = [
  { window: 0.02, near: null },
  { window: 0.04, near: 0.4 },
  { window: 0.07, near: 0.2 },
];
const LOCK_SECONDS = 1;
const TARGET_GAP = 0.2;     // least distance between one target and the next
const HEARING = 0.3;        // how far away a station starts to come through
const BAND_PER_TURN = 0.5;  // needle travel for one full turn of the knob
const GLYPHS = 'abcdefghkmnoprstuvwxyz#%&*+=?/<>';
const NOISE = { width: 132, height: 110, frames: 12, rate: 30 };

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const rules = REPS[rep - 1];
  const noise = createNoise();
  const chunks = affirmation.chunks.map(() => ({ sprite: null, runs: [], brightness: 0 }));
  const finale = createFinale(onComplete);
  let current = 0;
  let target = random(0.08, 0.92);
  let needle = startNeedle();
  let locked = 0;         // seconds inside the target window
  let staticLevel = 1;
  let signal = 0;         // 0 nothing, 1 on the station
  let clearing = 0;
  let grip = null;        // 'knob' or 'band' while touching
  let last = null;
  let touched = false;
  let time = 0;
  let scramble = [];
  let scrambleAge = 1;
  let parts;
  let face;
  let font;

  const stage = createStage(container, { layout, frame });
  const stopTracking = trackPointer(container, {
    down(point) {
      const { knob, band } = parts;
      if (Math.hypot(point.x - knob.x, point.y - knob.y) < knob.radius + 34) grip = 'knob';
      else if (point.y > band.y - 24 && point.y < band.y + band.height + 24) grip = 'band';
      else return;
      if (!touched) {
        touched = true;
        onFirstInput?.();
      }
      last = point;
    },
    move(point) {
      if (!grip || current >= chunks.length) return;
      const { knob, band } = parts;
      if (grip === 'band') {
        needle += (point.x - last.x) / band.width;
      } else {
        let turn = Math.atan2(point.y - knob.y, point.x - knob.x) - Math.atan2(last.y - knob.y, last.x - knob.x);
        if (turn > Math.PI) turn -= Math.PI * 2;
        if (turn < -Math.PI) turn += Math.PI * 2;
        // Right at the center, tiny movements would spin it wildly.
        if (Math.hypot(point.x - knob.x, point.y - knob.y) > 12) needle += (turn / (Math.PI * 2)) * BAND_PER_TURN;
      }
      needle = clamp(needle);
      last = point;
    },
    up() { grip = null; },
  });

  function startNeedle() {
    const { near } = rules;
    for (;;) {
      const at = near === null ? Math.random() : target + random(-near, near);
      if (at > 0.02 && at < 0.98 && Math.abs(at - target) > rules.window * 2) return at;
    }
  }

  function nextTarget() {
    const from = target;
    do target = random(0.08, 0.92); while (Math.abs(target - from) < TARGET_GAP);
  }

  function layout({ width, height, scale }) {
    const margin = 14;
    const screen = { x: margin + 10, y: height * 0.105, width: width - margin * 2 - 20, height: height * 0.4 };
    const band = { x: margin + 26, y: height * 0.635, width: width - margin * 2 - 52, height: Math.min(74, height * 0.09) };
    parts = {
      margin,
      screen,
      band,
      meter: { x: width / 2, y: height * 0.6 },
      knob: { x: width / 2, y: height * 0.845, radius: 45 },
    };
    face = drawFace(width, height, scale, parts);
    const phrase = layoutPhrase(affirmation.chunks, {
      width, height, family: ROUNDED, weight: 400,
      centerY: screen.y + screen.height / 2, maxHeight: screen.height * 0.86, maxSize: 54,
    });
    font = phrase.font;
    chunks.forEach((chunk, i) => {
      chunk.runs = phrase.chunks[i].runs;
      chunk.sprite = createGlowText(phrase.chunks[i], { ...phrase, scale, core: '#effffc', glow: color });
    });
    scramble = [];
  }

  function update(dt) {
    time += dt;
    scrambleAge += dt;
    const done = current >= chunks.length;
    if (done) {
      signal += (1 - signal) * (1 - Math.exp(-6 * dt));
      staticLevel += (0 - staticLevel) * (1 - Math.exp(-3 * dt));
      clearing += dt;
      return;
    }
    const off = Math.max(0, Math.abs(needle - target) - rules.window);
    const near = smooth(1 - off / HEARING);
    signal += (near - signal) * (1 - Math.exp(-14 * dt));
    staticLevel += (lerp(1, 0.12, near) - staticLevel) * (1 - Math.exp(-9 * dt));
    locked = off === 0 ? locked + dt : 0;
    if (locked >= LOCK_SECONDS) {
      locked = 0;
      current += 1;
      scramble = [];
      signal = 0;
      if (current < chunks.length) nextTarget();
    }
  }

  function frame(ctx, dt) {
    update(dt);
    const bloom = clearing > 0.8 ? finale.update(dt) : 0;
    const warm = smooth(clearing / 1.5);
    const { width, height } = stage;
    const { screen, band, meter, knob } = parts;
    ctx.drawImage(face, 0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(screen.x, screen.y, screen.width, screen.height, 16);
    ctx.clip();
    ctx.globalAlpha = 0.55 * staticLevel;
    ctx.imageSmoothingEnabled = false;
    const cell = Math.floor(time * NOISE.rate) % NOISE.frames;
    ctx.drawImage(noise[cell], screen.x, screen.y, screen.width, screen.height);
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 1;
    chunks.forEach((chunk, i) => {
      if (i < current) {
        chunk.brightness = Math.min(1, chunk.brightness + dt / 0.25);
        drawGlowText(ctx, chunk.sprite, chunk.brightness, bloom * 0.8);
      } else if (i === current) {
        drawTuning(ctx, chunk);
      }
    });
    ctx.restore();

    if (warm > 0) {
      drawLight(ctx, width / 2, band.y + band.height / 2, width * 0.75, '#ffb060', 0.4 * warm);
      drawLight(ctx, width / 2, screen.y + screen.height / 2, width * 0.7, color, 0.14 * warm);
    }
    drawMeter(ctx, meter, clearing ? 1 : signal, locked / LOCK_SECONDS, color);
    const x = band.x + needle * band.width;
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(x + 1.5, band.y + 3, 2.5, band.height - 6);
    ctx.fillStyle = '#d8301f';
    ctx.fillRect(x - 1.25, band.y + 3, 2.5, band.height - 6);
    // The knob makes way for the rep count, which appears in the same place.
    ctx.globalAlpha = 1 - smooth(clearing - 1.5);
    drawKnob(ctx, knob, (needle / BAND_PER_TURN) * Math.PI * 2, warm);
    ctx.globalAlpha = 1;
  }

  /** The current chunk, from scrambled and jumpy to crisp as the signal clears. */
  function drawTuning(ctx, chunk) {
    const mess = 1 - signal;
    if (scrambleAge > 0.08 || !scramble.length) {
      scrambleAge = 0;
      scramble = chunk.runs.flatMap((run) => {
        ctx.font = font;
        return [...run.text].map((letter, i) => ({
          letter: letter !== ' ' && Math.random() < mess * 1.1 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : letter,
          x: run.x + ctx.measureText(run.text.slice(0, i)).width + random(-9, 9) * mess,
          y: run.y + random(-11, 11) * mess,
        }));
      });
    }
    ctx.font = font;
    const crisp = smooth((signal - 0.9) / 0.1);
    ctx.fillStyle = `rgba(205,255,247,${lerp(0.1, 0.9, signal) * (1 - crisp)})`;
    for (const { letter, x, y } of scramble) ctx.fillText(letter, x, y);
    drawGlowText(ctx, chunk.sprite, crisp * 0.85);
  }

  return {
    destroy() {
      stopTracking();
      stage.destroy();
    },
  };
}

/** A few frames of gray noise, cycled. Making them live would cost far more. */
function createNoise() {
  return Array.from({ length: NOISE.frames }, () => {
    const { canvas, ctx } = createCanvas(NOISE.width, NOISE.height, 1);
    const image = ctx.createImageData(NOISE.width, NOISE.height);
    const words = new Uint32Array(image.data.buffer);
    for (let i = 0; i < words.length; i++) {
      const gray = Math.floor(Math.random() ** 1.6 * 215);
      words[i] = 0xff000000 | (gray << 16) | (gray << 8) | gray;
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  });
}

function drawFace(width, height, scale, { margin, screen, band }) {
  const { canvas, ctx } = createCanvas(width, height, scale);
  const wood = ctx.createLinearGradient(0, 0, width, 0);
  wood.addColorStop(0, '#1d110a');
  wood.addColorStop(0.5, '#36210f');
  wood.addColorStop(1, '#190e08');
  ctx.fillStyle = wood;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 90; i++) { // grain
    const x = random(0, width);
    const bend = random(-9, 9);
    ctx.strokeStyle = Math.random() < 0.6 ? `rgba(8,4,2,${random(0.1, 0.35)})` : `rgba(150,95,50,${random(0.03, 0.1)})`;
    ctx.lineWidth = random(0.5, 1.8);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + bend, height * 0.35, x - bend, height * 0.65, x + bend / 2, height);
    ctx.stroke();
  }

  const top = screen.y - 14;
  ctx.fillStyle = 'rgba(8,5,3,0.55)';
  ctx.beginPath();
  ctx.roundRect(margin, top, width - margin * 2, band.y + band.height + 18 - top, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,150,90,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#060809';
  ctx.beginPath();
  ctx.roundRect(screen.x, screen.y, screen.width, screen.height, 16);
  ctx.fill();

  const cream = ctx.createLinearGradient(0, band.y, 0, band.y + band.height);
  cream.addColorStop(0, '#cdb888');
  cream.addColorStop(0.5, '#ead8ab');
  cream.addColorStop(1, '#bfa977');
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.roundRect(band.x - 12, band.y, band.width + 24, band.height, 10);
  ctx.fill();
  ctx.fillStyle = '#4a3420';
  ctx.textAlign = 'center';
  ctx.font = `500 11px ${ROUNDED}`;
  for (let i = 0; i <= 50; i++) {
    const x = band.x + (i / 50) * band.width;
    const major = i % 10 === 0;
    const length = major ? 17 : i % 5 === 0 ? 12 : 7;
    ctx.fillRect(x - 0.5, band.y + 8, 1, length);
    if (major) ctx.fillText(String(88 + (i / 10) * 4), x, band.y + 40);
  }
  ctx.globalAlpha = 0.55;
  ctx.font = `500 9px ${ROUNDED}`;
  ctx.fillText('FM   MHz', width / 2, band.y + band.height - 10);
  ctx.globalAlpha = 1;
  return canvas;
}

function drawMeter(ctx, { x, y }, level, lock, color) {
  const bars = 5;
  ctx.save();
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (let i = 0; i < bars; i++) {
    const from = Math.PI * (1.2 + (i / bars) * 0.6) + 0.07;
    const on = clamp(level * bars - i);
    ctx.beginPath();
    ctx.arc(x, y + 22, 52, from, from + (Math.PI * 0.6) / bars - 0.14);
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.globalAlpha = on * lerp(0.75, 1, lock);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawKnob(ctx, { x, y, radius }, angle, warm) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.arc(0, 5, radius + 7, 0, 7);
  ctx.fill();
  const metal = ctx.createLinearGradient(-radius, -radius, radius, radius);
  metal.addColorStop(0, '#6b5138');
  metal.addColorStop(0.5, '#33251a');
  metal.addColorStop(1, '#1a120c');
  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, 7);
  ctx.fill();
  ctx.strokeStyle = `rgba(220,170,110,${0.35 + 0.4 * warm})`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.rotate(angle);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 28; i++) {
    ctx.rotate((Math.PI * 2) / 28);
    ctx.beginPath();
    ctx.moveTo(0, -radius + 3);
    ctx.lineTo(0, -radius + 9);
    ctx.stroke();
  }
  ctx.fillStyle = '#2a1d13';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.7, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#ead8ab';
  ctx.beginPath();
  ctx.roundRect(-2, -radius * 0.62, 4, 15, 2);
  ctx.fill();
  ctx.restore();
}
