import {
  SERIF, clamp, createFinale, createGlowText, createStage, drawGlowText,
  drawLight, layoutPhrase, lerp, mix, random, smooth, trackPointer,
} from './common.js';

const HOLD_SECONDS = [4, 3, 2]; // per chunk, by rep
const BREATHE_IN = 4;
const BREATHE_OUT = 6;
const COAL = 12;                // radius

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const seconds = HOLD_SECONDS[rep - 1];
  const chunks = affirmation.chunks.map(() => ({ sprite: null, progress: 0 }));
  const finale = createFinale(onComplete, 3.6);
  const sparks = [];
  let holding = false;
  let touched = false;
  let current = 0;
  let heat = 0;       // 0 dull red, 1 amber
  let breath = 0;
  let ring = 0;       // ring visibility
  let flame = 0;
  let time = 0;

  const stage = createStage(container, { layout, frame });
  const stopTracking = trackPointer(container, {
    down() {
      if (!touched) {
        touched = true;
        onFirstInput?.();
      }
      holding = true;
      breath = 0;
    },
    up() { holding = false; },
  });

  function layout({ width, height, scale }) {
    const phrase = layoutPhrase(affirmation.chunks, {
      width, height, family: SERIF, weight: 500, centerY: height * 0.36, maxHeight: height * 0.42, maxSize: 60,
    });
    chunks.forEach((chunk, i) => {
      chunk.sprite = createGlowText(phrase.chunks[i], { ...phrase, scale, core: '#fff1da', glow: color });
    });
  }

  function update(dt) {
    time += dt;
    const done = current >= chunks.length;
    const active = holding && !done;
    heat += ((active || done ? 1 : 0) - heat) * (1 - Math.exp(-dt / (active || done ? 1.1 : 2)));
    ring += ((active ? 1 : 0) - ring) * (1 - Math.exp(-4 * dt));
    breath += dt;

    if (active) {
      const chunk = chunks[current];
      chunk.progress = Math.min(1, chunk.progress + dt / seconds);
      if (chunk.progress === 1) current += 1;
    } else if (!done) {
      const chunk = chunks[current];
      chunk.progress = Math.max(0, chunk.progress - (dt / seconds) * 0.5);
    } else {
      flame = Math.min(1, flame + dt / 0.9);
    }

    if (Math.random() < dt * (heat * 7 + flame * 5)) {
      sparks.push({ x: random(-9, 9), y: 0, vx: random(-9, 9), vy: random(-75, -30), life: random(0.7, 1.7), age: 0 });
    }
    for (const spark of sparks) {
      spark.age += dt;
      spark.x += (spark.vx + Math.sin(time * 5 + spark.life * 20) * 9) * dt;
      spark.y += spark.vy * dt;
    }
    while (sparks.length && sparks[0].age > 2) sparks.shift();
    return done;
  }

  function frame(ctx, dt) {
    const done = update(dt);
    const bloom = done ? finale.update(dt) : 0;
    const { width, height } = stage;
    const x = width / 2;
    const y = height * 0.75;
    ctx.fillStyle = '#040303';
    ctx.fillRect(0, 0, width, height);

    const flicker = 1 + 0.05 * Math.sin(time * 9) + 0.04 * Math.sin(time * 14.3 + 1);
    const lit = (current + (chunks[current]?.progress ?? 0)) / chunks.length;
    drawLight(ctx, x, y - 20, lerp(90, height * lerp(0.4, 0.78, lit), heat), '#ff7a22',
      lerp(0.12, 0.36, heat) * flicker + bloom * 0.08);

    for (const chunk of chunks) {
      const waver = chunk.progress < 1 ? 1 : 0.97 + 0.03 * flicker;
      drawGlowText(ctx, chunk.sprite, smooth(chunk.progress) * waver, bloom * 0.7);
    }

    if (ring > 0.01) {
      const t = breath % (BREATHE_IN + BREATHE_OUT);
      const open = t < BREATHE_IN ? smooth(t / BREATHE_IN) : 1 - smooth((t - BREATHE_IN) / BREATHE_OUT);
      ctx.strokeStyle = mix('#ff9a4a', color, open, 0.42 * ring);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, lerp(28, 78, open), 0, Math.PI * 2);
      ctx.stroke();
    }

    drawCoal(ctx, x, y, heat, flicker);
    if (flame > 0) drawFlame(ctx, x, y + 5, smooth(flame), time);

    for (const spark of sparks) {
      const alpha = 1 - spark.age / spark.life;
      if (alpha <= 0) continue;
      ctx.fillStyle = `rgba(255,190,110,${alpha})`;
      ctx.beginPath();
      ctx.arc(x + spark.x, y + spark.y, 1.2, 0, 7);
      ctx.fill();
    }
  }

  return {
    destroy() {
      stopTracking();
      stage.destroy();
    },
  };
}

function drawCoal(ctx, x, y, heat, flicker) {
  ctx.save();
  ctx.translate(x, y);
  const body = ctx.createRadialGradient(-1, 1, 0, 0, 0, COAL * 1.15);
  body.addColorStop(0, mix('#a8301a', '#ffe0a0', heat));
  body.addColorStop(0.5, mix('#6a1a10', '#ff9a30', heat));
  body.addColorStop(1, mix('#200806', '#a83208', heat));
  drawLight(ctx, 0, 0, 46 * flicker, '#ff5a1e', lerp(0.22, 0.65, heat));
  ctx.fillStyle = body;
  ctx.beginPath();
  for (let i = 0; i <= 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    const r = COAL * [1, 0.92, 1.05, 0.9, 1.02, 0.95, 1.08, 0.9, 0.98, 1][i];
    ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r * 0.86);
  }
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.strokeStyle = `rgba(20,5,3,${lerp(0.6, 0.3, heat)})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-9, -2);
  ctx.lineTo(-2, 1);
  ctx.lineTo(2, -7);
  ctx.moveTo(-2, 1);
  ctx.lineTo(5, 6);
  ctx.stroke();
  ctx.restore();
}

function drawFlame(ctx, x, y, size, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  for (const [w, h, fill, speed] of [[17, 74, 'rgba(255,96,20,.55)', 5], [12, 54, 'rgba(255,165,50,.65)', 7], [7, 31, 'rgba(255,235,180,.8)', 9]]) {
    const height = h * size * (1 + 0.07 * Math.sin(time * speed) + 0.05 * Math.sin(time * speed * 1.7));
    const lean = 5 * size * Math.sin(time * speed * 0.45 + h);
    const width = w * size;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-width * 1.35, 0, -width * 0.9, -height * 0.5, lean, -height);
    ctx.bezierCurveTo(width * 0.9, -height * 0.5, width * 1.35, 0, 0, 4);
    ctx.fill();
  }
  ctx.restore();
}
