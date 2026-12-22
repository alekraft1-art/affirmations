import {
  SERIF, clamp, createCanvas, createFinale, createGlowText, createStage, createStars,
  drawGlowText, drawLight, drawStars, layoutPhrase, random, smooth, trackPointer,
} from './common.js';

// Index is rep - 1. brush is a width in pixels; regrow is fog per second.
const REPS = [
  { brush: 40, regrow: 0.03 },
  { brush: 55, regrow: 0.02 },
  { brush: 75, regrow: 0.01 },
];
const CELL = 4;           // pixels per fog cell
const DENSITY = 0.94;
const CLEARED = 0.7;      // share of a chunk to wipe before it locks
const CLEAR_TIME = 1.5;

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const rules = REPS[rep - 1];
  const chunks = affirmation.chunks.map(() => ({ sprite: null, cells: [], locked: false, flash: 0 }));
  const finale = createFinale(onComplete);

  // The fog is a grid of decimals from 0 (clear) to 1. It drives both the
  // picture and the progress. Regrowth is far too slow for 8-bit pixels.
  let cols;
  let rows;
  let fog;
  let cap;                // the most fog each cell may hold; 0 over locked chunks
  let mask;
  let pixels;
  let texture;
  let layer;
  let scene;
  let last = null;
  let touched = false;
  let clearing = 0;       // seconds since the last chunk locked

  const stage = createStage(container, { layout, frame });
  const stopTracking = trackPointer(container, {
    down(point) {
      if (!touched) {
        touched = true;
        onFirstInput?.();
      }
      last = point;
      wipe(point, point);
    },
    move(point) {
      wipe(last, point);
      last = point;
    },
  });

  function layout({ width, height, scale }) {
    const phrase = layoutPhrase(affirmation.chunks, { width, height, family: SERIF, weight: 500 });
    cols = Math.ceil(width / CELL) + 1;
    rows = Math.ceil(height / CELL) + 1;
    fog = new Float32Array(cols * rows).fill(1);
    cap = new Float32Array(cols * rows).fill(1);
    mask = createCanvas(cols, rows, 1);
    pixels = mask.ctx.createImageData(cols, rows);
    layer = createCanvas(width, height, 1);
    texture = drawFogTexture(width, height);
    scene = affirmation.variant === 'mirror' ? drawMirror(width, height, scale) : drawWindow(width, height, scale);

    chunks.forEach((chunk, i) => {
      const { runs } = phrase.chunks[i];
      chunk.boxes = runs.map((run) => ({
        left: run.x, right: run.x + run.width, top: run.y - phrase.size * 0.75, bottom: run.y + phrase.size * 0.18,
      }));
      chunk.sprite = createGlowText(phrase.chunks[i], { ...phrase, scale, core: '#f6faff', glow: color });
      chunk.cells = [];
      for (let index = 0; index < fog.length; index++) {
        if (distance(chunk, index) === 0) chunk.cells.push(index);
      }
      if (chunk.locked) protect(chunk);
    });
  }

  /** Pixels from a cell to the nearest edge of a chunk's text; 0 when inside. */
  function distance(chunk, index) {
    const x = (index % cols) * CELL;
    const y = Math.floor(index / cols) * CELL;
    return Math.min(...chunk.boxes.map((box) => Math.hypot(
      Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom),
    )));
  }

  function protect(chunk) {
    for (let i = 0; i < cap.length; i++) cap[i] = Math.min(cap[i], smooth((distance(chunk, i) - 4) / 26));
  }

  function wipe(from, to) {
    const radius = rules.brush / 2;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (radius / 3)));
    for (let step = 1; step <= steps; step++) {
      const x = from.x + ((to.x - from.x) * step) / steps;
      const y = from.y + ((to.y - from.y) * step) / steps;
      const top = Math.max(0, Math.floor((y - radius) / CELL));
      const bottom = Math.min(rows - 1, Math.ceil((y + radius) / CELL));
      const left = Math.max(0, Math.floor((x - radius) / CELL));
      const right = Math.min(cols - 1, Math.ceil((x + radius) / CELL));
      for (let row = top; row <= bottom; row++) {
        for (let col = left; col <= right; col++) {
          const edge = Math.hypot(col * CELL - x, row * CELL - y) / radius;
          const i = row * cols + col;
          fog[i] = Math.min(fog[i], smooth((edge - 0.55) / 0.45));
        }
      }
    }
    for (const chunk of chunks) {
      if (chunk.locked) continue;
      const clear = chunk.cells.reduce((count, i) => count + (fog[i] < 0.5), 0);
      if (clear >= chunk.cells.length * CLEARED) {
        chunk.locked = true;
        chunk.flash = 1;
        protect(chunk);
      }
    }
  }

  function frame(ctx, dt) {
    const { width, height } = stage;
    const done = chunks.every((chunk) => chunk.locked);
    if (done) clearing += dt;
    const bloom = clearing > CLEAR_TIME ? finale.update(dt) : 0;
    const overall = DENSITY * (1 - smooth(clearing / CLEAR_TIME));

    ctx.drawImage(scene, 0, 0, width, height);
    for (const chunk of chunks) {
      chunk.flash = Math.max(0, chunk.flash - dt / 1.2);
      drawGlowText(ctx, chunk.sprite, chunk.locked ? 1 : 0.8, Math.max(bloom * 0.8, smooth(chunk.flash)));
    }
    if (overall <= 0) return;

    const settle = 1 - Math.exp(-5 * dt);
    for (let i = 0; i < fog.length; i++) {
      const grown = Math.min(1, fog[i] + rules.regrow * dt);
      fog[i] = grown > cap[i] ? fog[i] + (cap[i] - fog[i]) * settle : grown;
      pixels.data[i * 4 + 3] = fog[i] * 255;
    }
    mask.ctx.putImageData(pixels, 0, 0);
    layer.ctx.globalCompositeOperation = 'copy';
    layer.ctx.drawImage(texture, 0, 0, width, height);
    layer.ctx.globalCompositeOperation = 'destination-in';
    layer.ctx.imageSmoothingQuality = 'high';
    layer.ctx.drawImage(mask.canvas, -CELL / 2, -CELL / 2, cols * CELL, rows * CELL);
    ctx.globalAlpha = overall;
    ctx.drawImage(layer.canvas, 0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  return {
    destroy() {
      stopTracking();
      stage.destroy();
    },
  };
}

function drawFogTexture(width, height) {
  const { canvas, ctx } = createCanvas(width, height, 1);
  const base = ctx.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, '#7f8b98');
  base.addColorStop(0.45, '#a3aeb9');
  base.addColorStop(1, '#77828f');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 170; i++) {
    const x = random(0, width);
    const y = random(0, height);
    const radius = random(20, 120);
    const tone = Math.random() < 0.5 ? '255,255,255' : '40,52,66';
    const blob = ctx.createRadialGradient(x, y, 0, x, y, radius);
    blob.addColorStop(0, `rgba(${tone},${random(0.03, 0.09)})`);
    blob.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = blob;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  // Fine condensation
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(255,255,255,${random(0.03, 0.14)})`;
    ctx.beginPath();
    ctx.arc(random(0, width), random(0, height), random(0.4, 1.3), 0, 7);
    ctx.fill();
  }
  return canvas;
}

function drawVignette(ctx, width, height, strength) {
  const shade = ctx.createRadialGradient(width / 2, height * 0.42, height * 0.2, width / 2, height * 0.42, height * 0.7);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
}

function drawMirror(width, height, scale) {
  const { canvas, ctx } = createCanvas(width, height, scale);
  const glass = ctx.createLinearGradient(0, 0, width, height);
  glass.addColorStop(0, '#141b24');
  glass.addColorStop(0.5, '#0b1017');
  glass.addColorStop(1, '#10161e');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, width, height);
  // Slanted reflections
  for (const [x, w, alpha] of [[-0.1, 0.35, 0.06], [0.34, 0.08, 0.05], [0.8, 0.4, 0.045]]) {
    const band = ctx.createLinearGradient(x * width, 0, (x + w) * width, 0);
    band.addColorStop(0, 'rgba(190,215,240,0)');
    band.addColorStop(0.5, `rgba(190,215,240,${alpha})`);
    band.addColorStop(1, 'rgba(190,215,240,0)');
    ctx.save();
    ctx.transform(1, 0, -0.35, 1, height * 0.17, 0);
    ctx.fillStyle = band;
    ctx.fillRect(x * width, 0, w * width, height);
    ctx.restore();
  }
  drawLight(ctx, width / 2, -height * 0.05, height * 0.4, '#a9c7e8', 0.16);
  drawVignette(ctx, width, height, 0.75);
  return canvas;
}

/** A moonlit lake between hills. */
function drawWindow(width, height, scale) {
  const { canvas, ctx } = createCanvas(width, height, scale);
  const shore = height * 0.72;
  const sky = ctx.createLinearGradient(0, 0, 0, shore);
  sky.addColorStop(0, '#060a18');
  sky.addColorStop(0.7, '#12203c');
  sky.addColorStop(1, '#2a3c5e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  drawStars(ctx, createStars(70, 0.6), width, height, 0, () => 0.7);

  const moon = { x: width * 0.76, y: height * 0.15 };
  drawLight(ctx, moon.x, moon.y, 190, '#a9c7e8', 0.4);
  ctx.fillStyle = '#e8f0fa';
  ctx.beginPath();
  ctx.arc(moon.x, moon.y, 23, 0, 7);
  ctx.fill();

  const hills = (color, base, size, phase) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, shore);
    for (let x = 0; x <= width + 4; x += 4) {
      const t = (x / width) * Math.PI * 2;
      ctx.lineTo(x, base - size * (Math.sin(t * 0.8 + phase) + 0.45 * Math.sin(t * 1.9 + phase * 2)));
    }
    ctx.lineTo(width + 4, shore);
    ctx.fill();
  };
  hills('#1b2b49', shore - 52, 26, 0.6);
  hills('#0f1a30', shore - 22, 17, 3.4);

  const lake = ctx.createLinearGradient(0, shore, 0, height);
  lake.addColorStop(0, '#22365a');
  lake.addColorStop(1, '#070c18');
  ctx.fillStyle = lake;
  ctx.fillRect(0, shore, width, height - shore);
  for (let y = shore + 5; y < height; y += random(5, 9)) {
    const depth = (y - shore) / (height - shore);
    const w = random(12, 30) + depth * 45;
    ctx.fillStyle = `rgba(200,220,245,${0.34 * (1 - depth) + 0.04})`;
    ctx.fillRect(moon.x - w / 2 + random(-8, 8), y, w, 1.4);
  }
  drawVignette(ctx, width, height, 0.5);
  return canvas;
}
