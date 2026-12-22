import {
  SERIF, clamp, createFinale, createGlowText, createStage, createStars, drawGlowText,
  drawLight, drawStars, layoutPhrase, lerp, mix, smooth, trackPointer,
} from './common.js';

// Index is rep - 1. follow is sun movement per finger movement; sink is pixels per second.
const REPS = [
  { follow: 0.6, sink: 40 },
  { follow: 0.8, sink: 25 },
  { follow: 1.0, sink: 10 },
];
const SUN = 35; // radius

// Sun height → sky colors from top to horizon.
const SKIES = [
  [0, ['#04050c', '#070a1a', '#0e1433']],
  [0.3, ['#070b22', '#121c4a', '#33306a']],
  [0.65, ['#141d4c', '#5a3c70', '#d8775c']],
  [1, ['#1d2d56', '#6b4759', '#d08a45']],
];

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const rules = REPS[rep - 1];
  const starry = affirmation.variant === 'stars';
  const stars = createStars(starry ? 190 : 50, 0.66);
  const count = affirmation.chunks.length;
  const chunks = affirmation.chunks.map(() => ({ sprite: null, brightness: 0 }));
  const finale = createFinale(onComplete, 3.6);
  let raised = 0;     // sun height, 0 to 1
  let shown = 0;      // the drawn height, which trails slightly for smoothness
  let reached = 0;    // chunks revealed so far
  let holding = false;
  let touched = false;
  let lastY = 0;
  let time = 0;
  let horizon;
  let bottom;
  let top;
  let hills;

  const stage = createStage(container, { layout, frame });
  const stopTracking = trackPointer(container, {
    down({ y }) {
      if (!touched) {
        touched = true;
        onFirstInput?.();
      }
      holding = true;
      lastY = y;
    },
    move({ y }) {
      raise(((lastY - y) * rules.follow) / (bottom - top));
      lastY = y;
    },
    up() { holding = false; },
  });

  function layout({ width, height, scale }) {
    horizon = height * 0.67;
    bottom = horizon + SUN + 8;
    top = height * 0.13;
    hills = [
      traceHills(width, height, horizon + 14, 13, 0.4),
      traceHills(width, height, horizon + 62, 20, 2.6),
    ];
    const phrase = layoutPhrase(affirmation.chunks, {
      width, height, family: SERIF, weight: 500, centerY: height * 0.4, maxHeight: height * 0.36, maxSize: 58,
    });
    chunks.forEach((chunk, i) => {
      chunk.sprite = createGlowText(phrase.chunks[i], { ...phrase, scale, core: '#fffaf0', glow: '#b4501a' });
    });
  }

  /** Each chunk passed is a checkpoint the sun never sinks below. */
  function raise(amount) {
    raised = clamp(raised + amount, reached / count, 1);
    while (reached < count && raised >= (reached + 1) / count - 1e-6) reached += 1;
  }

  function frame(ctx, dt) {
    time += dt;
    if (!holding) raise((-rules.sink * dt) / (bottom - top));
    shown += (raised - shown) * (1 - Math.exp(-14 * dt));
    chunks.forEach((chunk, i) => {
      if (i < reached) chunk.brightness = Math.min(1, chunk.brightness + dt / 0.5);
    });
    const bloom = reached === count ? finale.update(dt) : 0;

    const { width, height } = stage;
    const x = width / 2;
    const y = lerp(bottom, top, shown);
    const sky = ctx.createLinearGradient(0, 0, 0, horizon + 20);
    skyAt(shown).forEach((stop, i) => sky.addColorStop([0, 0.55, 1][i], stop));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    drawStars(ctx, stars, width, height, time, ({ order }) => (
      clamp((0.35 + order * 0.6 - shown) * 5) * (starry ? 0.95 : 0.6)));

    if (bloom > 0) drawRays(ctx, x, y, height, time, bloom);
    drawLight(ctx, x, y, lerp(170, 330, shown), '#ff9a4a', lerp(0.4, 0.42, shown));
    ctx.fillStyle = mix('#ff8a4a', '#fff0c4', shown);
    ctx.beginPath();
    ctx.arc(x, y, SUN, 0, Math.PI * 2);
    ctx.fill();

    const glow = smooth(shown);
    ctx.fillStyle = mix('#080a18', '#3a2838', glow);
    ctx.fill(hills[0].shape);
    ctx.fillStyle = mix('#04050c', '#1b1420', glow);
    ctx.fill(hills[1].shape);
    if (bloom > 0) {
      ctx.lineWidth = 2;
      hills.forEach(({ ridge }, i) => {
        ctx.strokeStyle = mix(color, '#ffe2a8', 0.4, bloom * [0.85, 0.4][i]);
        ctx.stroke(ridge);
      });
    }
    for (const chunk of chunks) drawGlowText(ctx, chunk.sprite, smooth(chunk.brightness), bloom * 0.5);
  }

  return {
    destroy() {
      stopTracking();
      stage.destroy();
    },
  };
}

function skyAt(height) {
  const next = Math.max(1, SKIES.findIndex(([at]) => at >= height));
  const [from, a] = SKIES[next - 1];
  const [to, b] = SKIES[next];
  return a.map((stop, i) => mix(stop, b[i], (height - from) / (to - from)));
}

function traceHills(width, height, base, size, phase) {
  const ridge = new Path2D();
  for (let x = -4; x <= width + 4; x += 4) {
    const t = (x / width) * Math.PI * 2;
    ridge.lineTo(x, base - size * (Math.sin(t * 0.7 + phase) + 0.4 * Math.sin(t * 1.7 + phase * 3)));
  }
  const shape = new Path2D(ridge);
  shape.lineTo(width + 4, height + 4);
  shape.lineTo(-4, height + 4);
  shape.closePath();
  return { ridge, shape };
}

function drawRays(ctx, x, y, height, time, strength) {
  const reach = height * 0.75 * (0.6 + 0.4 * strength);
  const fade = ctx.createRadialGradient(x, y, SUN, x, y, reach);
  fade.addColorStop(0, `rgba(255,225,160,${0.11 * strength})`);
  fade.addColorStop(1, 'rgba(255,225,160,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = fade;
  ctx.translate(x, y);
  ctx.rotate(time * 0.03);
  ctx.translate(-x, -y);
  ctx.beginPath();
  const rays = 14;
  for (let i = 0; i < rays; i++) {
    const angle = (i / rays) * Math.PI * 2;
    const spread = i % 2 ? 0.07 : 0.12;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle - spread) * reach, y + Math.sin(angle - spread) * reach);
    ctx.lineTo(x + Math.cos(angle + spread) * reach, y + Math.sin(angle + spread) * reach);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}
