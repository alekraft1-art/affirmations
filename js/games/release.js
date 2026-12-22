import {
  SERIF, clamp, createFinale, createGlowText, createStage, createStars, drawGlowText,
  drawLight, drawStars, layoutPhrase, lerp, smooth, trackPointer,
} from './common.js';

const FILL_SECONDS = [6, 4, 2.5]; // by rep
const RISE = 5;
const BETWEEN_CHUNKS = 1.2;
const WIDTH = 68;
const HEIGHT = 90;
const REACH = 85;                 // how far from the lantern a press still counts

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const fillSeconds = FILL_SECONDS[rep - 1];
  const chunks = affirmation.chunks.map(() => ({ sprite: null, brightness: 0, top: 0 }));
  const stars = createStars(42, 0.8);
  const finale = createFinale(onComplete, 3.4);
  let fill = 0;
  let holding = false;
  let touched = false;
  let tug = 0;          // seconds held while full
  let rising = -1;      // seconds since letting go, or -1 on the ground
  let wake = -1;        // seconds since the lantern cleared the phrase
  let time = 0;
  let ground;

  const stage = createStage(container, { layout, frame });
  const stopTracking = trackPointer(container, {
    down({ x, y }) {
      if (rising >= 0 || Math.hypot(x - stage.width / 2, y - ground) > REACH) return;
      if (!touched) {
        touched = true;
        onFirstInput?.();
      }
      holding = true;
    },
    up() {
      if (holding && fill >= 1) rising = 0;
      holding = false;
    },
  });

  function layout({ width, height, scale }) {
    ground = height - 125;
    const phrase = layoutPhrase(affirmation.chunks, {
      width, height, family: SERIF, weight: 500, centerY: height * 0.4, maxHeight: height * 0.4, maxSize: 60,
    });
    chunks.forEach((chunk, i) => {
      chunk.top = phrase.chunks[i].y;
      chunk.sprite = createGlowText(phrase.chunks[i], { ...phrase, scale, core: '#faf6ff', glow: color });
    });
  }

  /** Where the lantern is and how big and bright, from how long it has been rising. */
  function lantern() {
    const lift = clamp(tug / 1.5) * 10 + clamp((tug - 2) / 6) * 14;
    if (rising < 0) {
      return {
        x: Math.sin(time * 2.1) * lift * 0.35,
        y: ground - lift - Math.sin(time * 3.4) * lift * 0.18,
        size: 1,
        alpha: 1,
        tilt: Math.sin(time * 2.1 + 0.6) * lift * 0.006,
      };
    }
    const t = clamp(rising / RISE);
    const along = (1 - (1 - t) ** 1.8) * smooth(rising / 1.4); // a soft start, then a long drift
    return {
      x: Math.sin(rising * 1.5) * 20 * smooth(rising / 1.5),
      y: lerp(ground - lift, stage.height * 0.07, along),
      size: lerp(1, 0.1, smooth(t * 1.02)),
      alpha: 1 - smooth((rising - RISE + 0.5) / 0.9),
      tilt: Math.sin(rising * 1.5 + 0.6) * 0.07,
    };
  }

  function update(dt) {
    time += dt;
    if (rising >= 0) rising += dt;
    else if (holding) {
      fill = Math.min(1, fill + dt / fillSeconds);
      if (fill === 1) tug += dt;
    } else {
      fill = Math.max(0, fill - (dt / fillSeconds) * 0.5);
    }
  }

  function frame(ctx, dt) {
    update(dt);
    const at = lantern();
    const { width, height } = stage;
    if (rising >= 0 && (wake >= 0 || at.y < chunks[0].top)) wake = Math.max(0, wake) + dt;
    chunks.forEach((chunk, i) => {
      if (wake > i * BETWEEN_CHUNKS) chunk.brightness = Math.min(1, chunk.brightness + dt / 1.1);
    });
    const done = rising > RISE + 0.6 && chunks.every((c) => c.brightness >= 1);
    const bloom = done ? finale.update(dt) : 0;

    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#05050f');
    sky.addColorStop(0.7, '#0c0b20');
    sky.addColorStop(1, '#151231');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    drawStars(ctx, stars, width, height, time, ({ order }) => 0.2 + order * 0.4);

    for (const chunk of chunks) drawGlowText(ctx, chunk.sprite, smooth(chunk.brightness), bloom * 0.8);
    if (at.alpha > 0) {
      // Light it throws on the ground
      if (rising < 0) drawLight(ctx, width / 2, ground + 60, 150, '#ff9d4a', 0.16 * fill);
      drawLantern(ctx, { ...at, x: width / 2 + at.x }, fill, time);
    }
  }

  return {
    destroy() {
      stopTracking();
      stage.destroy();
    },
  };
}

function drawLantern(ctx, { x, y, size, alpha, tilt }, fill, time) {
  const flicker = 1 + 0.04 * Math.sin(time * 8) + 0.03 * Math.sin(time * 13);
  const w = WIDTH / 2;
  const h = HEIGHT / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  drawLight(ctx, 0, 0, lerp(60, 175, fill) * lerp(0.4, 1, size) * flicker, '#ffab58', 0.6 * fill * alpha);
  ctx.rotate(tilt);
  ctx.scale(size, size);

  const paper = new Path2D();
  paper.moveTo(-w * 0.68, h);
  paper.bezierCurveTo(-w * 0.95, h * 0.3, -w * 1.1, -h * 0.35, -w * 0.86, -h * 0.78);
  paper.quadraticCurveTo(0, -h * 1.22, w * 0.86, -h * 0.78);
  paper.bezierCurveTo(w * 1.1, -h * 0.35, w * 0.95, h * 0.3, w * 0.68, h);
  paper.quadraticCurveTo(0, h * 1.12, -w * 0.68, h);
  ctx.fillStyle = '#5d564f';
  ctx.fill(paper);

  // Light climbs from the bottom up.
  if (fill > 0) {
    const light = ctx.createLinearGradient(0, h, 0, -h);
    const edge = fill * 1.25;
    light.addColorStop(0, 'rgba(255,238,190,1)');
    light.addColorStop(clamp(edge - 0.25), `rgba(255,${Math.round(lerp(150, 196, fill))},100,.95)`);
    if (edge < 1) light.addColorStop(edge, 'rgba(255,150,70,0)');
    ctx.fillStyle = light;
    ctx.fill(paper);
  }

  ctx.save();
  ctx.clip(paper);
  ctx.strokeStyle = 'rgba(70,40,20,0.28)';
  ctx.lineWidth = 1;
  for (const rib of [-0.62, -0.22, 0.22, 0.62]) {
    ctx.beginPath();
    ctx.moveTo(rib * w * 0.75, h * 1.1);
    ctx.quadraticCurveTo(rib * w * 1.5, -h * 0.2, rib * w * 0.7, -h * 1.1);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(90,58,34,0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, h, w * 0.68, 4.5, 0, 0, 7);
  ctx.stroke();
  ctx.restore();
}
