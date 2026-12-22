// Shared by every game: canvas and frame loop, phrase layout, glow, finale timing.

export const ROUNDED = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif';

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const random = (lo, hi) => lo + Math.random() * (hi - lo);
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

export function createCanvas(width, height, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  return { canvas, ctx };
}

/**
 * A full-screen canvas with a frame loop that stops while the app is hidden.
 * layout(stage) runs at start and on every resize; frame(ctx, dt) gets seconds.
 */
export function createStage(container, { layout, frame }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  container.append(canvas);

  const stage = { canvas, ctx, width: 0, height: 0, scale: 1, destroy };
  let raf = 0;
  let last = 0;

  function resize() {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height || (width === stage.width && height === stage.height)) return;
    stage.width = width;
    stage.height = height;
    stage.scale = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * stage.scale);
    canvas.height = Math.round(height * stage.scale);
    layout(stage);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (dt <= 0) return;
    ctx.setTransform(stage.scale, 0, 0, stage.scale, 0, 0);
    frame(ctx, dt);
  }

  function run() {
    cancelAnimationFrame(raf);
    if (document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function destroy() {
    cancelAnimationFrame(raf);
    observer.disconnect();
    document.removeEventListener('visibilitychange', run);
    canvas.remove();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  document.addEventListener('visibilitychange', run);
  resize();
  run();
  return stage;
}

/**
 * Lays the phrase out centered at the largest size that fits.
 * Returns { size, chunks: [{ runs: [{ text, x, y }], x, y, width, height }] }
 * where a run's y is its baseline and the box covers the whole chunk.
 */
export function layoutPhrase(chunks, {
  width, height, centerY = height * 0.42, maxHeight = height * 0.5,
  family, weight = 400, maxSize = 76, lineHeight = 1.22,
}) {
  const { ctx } = createCanvas(1, 1, 1);
  const maxWidth = width * 0.85;
  const words = chunks.flatMap((text, chunk) => text.split(' ').map((word) => ({ word, chunk })));
  const fontAt = (size) => `${weight} ${size}px ${family}`;
  const textOf = (line) => line.map((w) => w.word).join(' ');

  let size = maxSize;
  let lines;
  for (; ; size--) {
    ctx.font = fontAt(size);
    lines = [];
    for (const word of words) {
      const line = lines.at(-1);
      if (line && ctx.measureText(textOf([...line, word])).width <= maxWidth) line.push(word);
      else lines.push([word]);
    }
    const fits = lines.every((line) => ctx.measureText(textOf(line)).width <= maxWidth)
      && lines.length * size * lineHeight <= maxHeight;
    if (fits || size <= 14) break;
  }

  const result = chunks.map(() => ({ runs: [] }));
  const top = centerY - (lines.length * size * lineHeight) / 2;
  lines.forEach((line, row) => {
    const left = (width - ctx.measureText(textOf(line)).width) / 2;
    const y = top + (row + 0.5) * size * lineHeight + size * 0.34;
    for (let i = 0; i < line.length;) {
      let end = i;
      while (end < line.length && line[end].chunk === line[i].chunk) end++;
      const before = i ? ctx.measureText(`${textOf(line.slice(0, i))} `).width : 0;
      const text = textOf(line.slice(i, end));
      result[line[i].chunk].runs.push({ text, x: left + before, y, width: ctx.measureText(text).width });
      i = end;
    }
  });
  for (const chunk of result) {
    const right = Math.max(...chunk.runs.map((r) => r.x + r.width));
    const bottom = Math.max(...chunk.runs.map((r) => r.y + size * 0.3));
    chunk.x = Math.min(...chunk.runs.map((r) => r.x));
    chunk.y = Math.min(...chunk.runs.map((r) => r.y - size));
    chunk.width = right - chunk.x;
    chunk.height = bottom - chunk.y;
  }
  return { size, font: fontAt(size), chunks: result };
}

/**
 * Pre-renders a chunk as sharp text plus a blurred glow, because blurring live
 * is too slow on a phone. Games draw it with drawGlowText and vary only alpha.
 */
export function createGlowText(chunk, { font, size, scale, core, glow }) {
  const pad = Math.ceil(size * 1.1);
  const width = chunk.width + pad * 2;
  const height = chunk.height + pad * 2;
  const x = chunk.x - pad;
  const y = chunk.y - pad;
  const write = (ctx) => chunk.runs.forEach((run) => ctx.fillText(run.text, run.x - x, run.y - y));

  const text = createCanvas(width, height, scale);
  text.ctx.font = font;
  text.ctx.fillStyle = core;
  text.ctx.shadowColor = glow;          // a tight colored edge around the core
  text.ctx.shadowBlur = size * 0.09 * scale;
  write(text.ctx);
  write(text.ctx);

  // Draw off-canvas and let only the shadow land inside. The glow is soft, so
  // 1x resolution is enough.
  const halo = createCanvas(width, height, 1);
  halo.ctx.font = font;
  halo.ctx.shadowColor = glow;
  halo.ctx.shadowOffsetX = width * 2;
  halo.ctx.translate(-width * 2, 0);
  for (const [blur, alpha] of [[0.25, 0.9], [0.6, 0.8], [1.2, 0.8]]) {
    halo.ctx.shadowBlur = size * blur;
    halo.ctx.globalAlpha = alpha;
    write(halo.ctx);
  }
  return { text: text.canvas, halo: halo.canvas, x, y, width, height };
}

export function drawGlowText(ctx, sprite, brightness, bloom = 0) {
  if (brightness <= 0.003) return;
  const { x, y, width, height } = sprite;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(brightness);
  ctx.drawImage(sprite.halo, x, y, width, height);
  if (bloom > 0) {
    ctx.globalAlpha = clamp(brightness * bloom);
    ctx.drawImage(sprite.halo, x, y, width, height);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = clamp(brightness);
  ctx.drawImage(sprite.text, x, y, width, height);
  ctx.restore();
}

/** Eases bloom in, holds the full phrase, then calls onDone once. */
export function createFinale(onDone, hold = 3) {
  let time = 0;
  let done = false;
  return {
    update(dt) {
      time += dt;
      if (!done && time >= hold) {
        done = true;
        onDone();
      }
      return smooth(time);
    },
  };
}
