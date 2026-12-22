import {
  SERIF, clamp, createCanvas, createFinale, createStage, drawLight,
  lerp, random, smooth, trackPointer,
} from './common.js';

// Index is rep - 1. turn is in degrees; near is how close to its slot a shard starts.
const REPS = [
  { turn: 60, near: 0, snap: 30 },
  { turn: 30, near: 0.4, snap: 45 },
  { turn: 10, near: 0.68, snap: 60 },
];
const GLIDE = 0.3;
const POUR = 0.8;
const ZIGZAG = [0, 0.7, -0.5, 0.9, -0.2, -1, 0.5, -0.6, 0.8, 0];

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const rules = REPS[rep - 1];
  const count = affirmation.chunks.length;
  // Shard positions are offsets from their slot, in bowl radii, so they survive a resize.
  const shards = affirmation.chunks.map((text) => ({
    text, x: 0, y: 0, angle: 0, placed: false, glide: 1, from: null, sprite: null,
  }));
  // Seam i runs between shards i and i + 1. Gold runs once thinly when the first
  // of the two is placed, then fully when both are.
  const seams = Array.from({ length: count - 1 }, () => ({ points: [], thin: 0, full: 0 }));
  const finale = createFinale(onComplete, 3.8);
  let order = [...shards];  // drawing order; last is on top
  let bowl = null;
  let held = null;
  let grab = null;
  let touched = false;
  let scattered = false;
  let finished = 0;

  const stage = createStage(container, { layout, frame });
  const stopTracking = trackPointer(container, {
    down(point) {
      held = pick(point);
      if (!held) return;
      if (!touched) {
        touched = true;
        onFirstInput?.();
      }
      order = [...order.filter((s) => s !== held), held];
      const at = position(held);
      grab = { x: at.x - point.x, y: at.y - point.y };
    },
    move(point) {
      if (!held) return;
      const x = clamp(point.x + grab.x, 20, stage.width - 20);
      const y = clamp(point.y + grab.y, 40, stage.height - 40);
      held.x = (x - bowl.x) / bowl.radius;
      held.y = (y - bowl.y - held.slot) / bowl.radius;
    },
    up() {
      if (held && Math.hypot(held.x, held.y) * bowl.radius < rules.snap) {
        held.placed = true;
        held.glide = 0;
        held.from = { x: held.x, y: held.y, angle: held.angle };
        order = [held, ...order.filter((s) => s !== held)];
      }
      held = null;
    },
  });

  const position = (shard) => ({ x: bowl.x + shard.x * bowl.radius, y: bowl.y + shard.slot + shard.y * bowl.radius });

  function layout({ width, height, scale }) {
    const radius = Math.min(width * 0.43, height * 0.24);
    bowl = createBowl(width / 2, height * 0.43, radius);
    // Seams follow the curve of the bowl, with a jagged edge.
    const front = bowl.rim + bowl.lip;
    seams.forEach((seam, i) => {
      const y = lerp(front, bowl.base, [0.42, 0.72][i] ?? (i + 1) / count);
      seam.points = ZIGZAG.map((jag, n) => {
        const across = (n / (ZIGZAG.length - 1)) * 2 - 1;
        const flip = i % 2 ? -1 : 1;
        return { x: across * radius * 1.12, y: y - across * across * radius * 0.17 + jag * flip * radius * 0.055 };
      });
    });
    shards.forEach((shard, i) => {
      const upper = i ? seams[i - 1].points[5].y : front;
      const lower = i < count - 1 ? seams[i].points[5].y : bowl.base;
      shard.slot = (upper + lower) / 2;
      shard.region = traceRegion(seams[i - 1]?.points, seams[i]?.points, radius);
      shard.sprite = drawShard(shard, bowl, { upper, lower, scale });
    });
    if (!scattered) scatter(width, height);
  }

  function scatter(width, height) {
    scattered = true;
    const flip = Math.random() < 0.5 ? 1 : -1;
    // One above the bowl, the rest below, alternating sides.
    const below = Math.max(1, count - 1);
    shards.forEach((shard, i) => {
      const start = i === 0
        ? { x: 0.5 + flip * 0.06, y: 0.175 }
        : { x: 0.5 + flip * (i % 2 ? -0.13 : 0.13), y: lerp(0.72, 0.89, below > 1 ? (i - 1) / (below - 1) : 0.5) };
      const pull = 1 - rules.near;
      shard.x = ((start.x * width - bowl.x) / bowl.radius) * pull;
      shard.y = ((start.y * height - bowl.y - shard.slot) / bowl.radius) * pull;
      shard.angle = (random(0.5, 1) * rules.turn * (Math.random() < 0.5 ? -1 : 1) * Math.PI) / 180;
    });
  }

  /** The topmost loose shard under the finger, or the nearest one close by. */
  function pick(point) {
    const { ctx } = stage;
    const loose = order.filter((s) => !s.placed).reverse();
    const hit = loose.find((shard) => {
      const at = position(shard);
      const dx = point.x - at.x;
      const dy = point.y - at.y;
      const x = dx * Math.cos(-shard.angle) - dy * Math.sin(-shard.angle);
      const y = dx * Math.sin(-shard.angle) + dy * Math.cos(-shard.angle) + shard.slot;
      ctx.save();
      ctx.resetTransform();
      const inside = ctx.isPointInPath(bowl.path, x, y) && ctx.isPointInPath(shard.region, x, y);
      ctx.restore();
      return inside;
    });
    if (hit) return hit;
    const away = (s) => Math.hypot(position(s).x - point.x, position(s).y - point.y);
    const nearest = loose.sort((a, b) => away(a) - away(b))[0];
    return nearest && away(nearest) < 60 ? nearest : null;
  }

  function update(dt) {
    for (const shard of shards) {
      if (!shard.placed || shard.glide >= 1) continue;
      shard.glide = Math.min(1, shard.glide + dt / GLIDE);
      const left = 1 - smooth(shard.glide);
      shard.x = shard.from.x * left;
      shard.y = shard.from.y * left;
      shard.angle = shard.from.angle * left;
    }
    seams.forEach((seam, i) => {
      const placed = [shards[i], shards[i + 1]].filter((s) => s.placed && s.glide >= 1).length;
      if (placed >= 1) seam.thin = Math.min(1, seam.thin + dt / POUR);
      if (placed === 2) seam.full = Math.min(1, seam.full + dt / POUR);
    });
    const whole = shards.every((s) => s.placed && s.glide >= 1) && seams.every((s) => s.full >= 1);
    if (whole) finished += dt;
    return whole;
  }

  function frame(ctx, dt) {
    const whole = update(dt);
    const bloom = whole ? finale.update(dt) : 0;
    const { width, height } = stage;
    const { radius } = bowl;
    ctx.fillStyle = '#08070a';
    ctx.fillRect(0, 0, width, height);
    drawLight(ctx, bowl.x, bowl.y, radius * 2.3, color, 0.05 + bloom * 0.3);

    ctx.save();
    ctx.translate(bowl.x, bowl.y);
    ctx.rotate(((5 * Math.PI) / 180) * Math.sin(clamp(finished / 3.4) * Math.PI));
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke(bowl.path);
    for (const shard of order) if (shard.placed) drawPiece(ctx, shard);
    ctx.save();
    ctx.clip(bowl.path);
    const pulse = bloom * (0.65 + 0.35 * Math.sin(finished * 3));
    for (const seam of seams) {
      strokeSeam(ctx, seam.points, seam.thin, 1.6, color, 0);
      strokeSeam(ctx, seam.points, seam.full, 4.2, color, 0.35 + pulse);
    }
    ctx.restore();
    if (bloom > 0) {
      ctx.globalAlpha = bloom;
      for (const { sprite, slot } of shards) {
        ctx.drawImage(sprite.lit, -sprite.width / 2, slot - sprite.height / 2, sprite.width, sprite.height);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    for (const shard of order) {
      if (shard.placed) continue;
      ctx.save();
      ctx.translate(bowl.x, bowl.y);
      if (shard === held) drawLight(ctx, shard.x * radius, shard.slot + shard.y * radius, radius * 0.95, color, 0.2);
      drawPiece(ctx, shard);
      ctx.restore();
    }
  }

  function drawPiece(ctx, { sprite, slot, x, y, angle }) {
    ctx.save();
    ctx.translate(x * bowl.radius, slot + y * bowl.radius);
    ctx.rotate(angle);
    ctx.drawImage(sprite.canvas, -sprite.width / 2, -sprite.height / 2, sprite.width, sprite.height);
    ctx.restore();
  }

  return {
    destroy() {
      stopTracking();
      stage.destroy();
    },
  };
}

/** Bowl shape around its own center. rim, lip and base are heights within it. */
function createBowl(x, y, radius) {
  const lip = radius * 0.17;
  const rim = -radius * 0.55;
  const base = radius * 0.72;
  const path = new Path2D();
  path.moveTo(-radius, rim);
  path.ellipse(0, rim, radius, lip, 0, Math.PI, Math.PI * 2);
  path.bezierCurveTo(radius * 0.98, rim + radius * 0.75, radius * 0.62, base - radius * 0.1, radius * 0.36, base - radius * 0.05);
  path.lineTo(radius * 0.34, base);
  path.quadraticCurveTo(0, base + radius * 0.07, -radius * 0.34, base);
  path.lineTo(-radius * 0.36, base - radius * 0.05);
  path.bezierCurveTo(-radius * 0.62, base - radius * 0.1, -radius * 0.98, rim + radius * 0.75, -radius, rim);
  path.closePath();
  return { x, y, radius, lip, rim, base, path };
}

function traceRegion(above, below, radius) {
  const far = radius * 1.12;
  const top = above ?? [{ x: -far, y: -radius * 2 }, { x: far, y: -radius * 2 }];
  const bottom = below ?? [{ x: -far, y: radius * 2 }, { x: far, y: radius * 2 }];
  const path = new Path2D();
  top.forEach((p) => path.lineTo(p.x, p.y));
  [...bottom].reverse().forEach((p) => path.lineTo(p.x, p.y));
  path.closePath();
  return path;
}

function drawShard(shard, bowl, { upper, lower, scale }) {
  const { radius, rim, lip, base } = bowl;
  const width = radius * 2.2;
  const height = radius * 2.2;
  const open = () => {
    const made = createCanvas(width, height, scale);
    made.ctx.translate(width / 2, height / 2 - shard.slot);
    return made;
  };

  const { canvas, ctx } = open();
  ctx.save();
  ctx.clip(bowl.path);
  ctx.clip(shard.region);
  const glaze = ctx.createLinearGradient(-radius, 0, radius, 0);
  glaze.addColorStop(0, '#a99a80');
  glaze.addColorStop(0.3, '#efe5cf');
  glaze.addColorStop(0.6, '#e6dac1');
  glaze.addColorStop(1, '#8f8069');
  ctx.fillStyle = glaze;
  ctx.fillRect(-radius, -radius * 2, radius * 2, radius * 4);
  const shade = ctx.createLinearGradient(0, rim, 0, base);
  shade.addColorStop(0, 'rgba(60,45,25,0)');
  shade.addColorStop(1, 'rgba(60,45,25,0.42)');
  ctx.fillStyle = shade;
  ctx.fillRect(-radius, rim, radius * 2, base - rim + 20);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(96,72,44,${random(0.05, 0.28)})`;
    ctx.beginPath();
    ctx.arc(random(-radius, radius), random(rim - lip, base), random(0.3, 1.1), 0, 7);
    ctx.fill();
  }
  // Inside of the bowl
  const inside = ctx.createLinearGradient(0, rim - lip, 0, rim + lip);
  inside.addColorStop(0, '#6d604c');
  inside.addColorStop(1, '#b3a489');
  ctx.fillStyle = inside;
  ctx.beginPath();
  ctx.ellipse(0, rim, radius * 0.97, lip * 0.88, 0, 0, 7);
  ctx.fill();
  // Broken edges
  ctx.strokeStyle = 'rgba(70,52,32,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke(shard.region);
  ctx.restore();

  const middle = (upper + lower) / 2;
  // The bowl narrows toward its base, and so does the room for text.
  const room = radius * 2 * (middle < base * 0.35 ? 0.82 : 0.68) * (lower >= base ? 0.76 : 1);
  let size = Math.min((lower - upper) * 0.5, 40);
  ctx.font = `600 ${size}px ${SERIF}`;
  const natural = ctx.measureText(shard.text).width;
  if (natural > room) size *= room / natural;
  const font = `600 ${size}px ${SERIF}`;
  const baseline = middle + size * 0.3 + (lower >= base ? -radius * 0.02 : radius * 0.015);
  ctx.fillStyle = '#3a2a1a';
  writeCurved(ctx, shard.text, font, baseline, radius);

  const lit = open();
  lit.ctx.fillStyle = '#6a4208';
  lit.ctx.shadowColor = '#ffd76a';
  lit.ctx.shadowBlur = size * 0.45 * scale;
  writeCurved(lit.ctx, shard.text, font, baseline, radius);
  writeCurved(lit.ctx, shard.text, font, baseline, radius);
  return { canvas, lit: lit.canvas, width, height };
}

/** Text along the bowl's curve: lowest in the middle, rising to the sides. */
function writeCurved(ctx, text, font, baseline, radius) {
  ctx.font = font;
  const total = ctx.measureText(text).width;
  for (let i = 0; i < text.length; i++) {
    const before = ctx.measureText(text.slice(0, i + 1)).width - ctx.measureText(text[i]).width;
    const half = ctx.measureText(text[i]).width / 2;
    const across = (before + half - total / 2) / radius;
    ctx.save();
    ctx.translate(across * radius, baseline - across * across * radius * 0.17);
    ctx.rotate(-across * 0.34);
    ctx.fillText(text[i], -half, 0);
    ctx.restore();
  }
}

function strokeSeam(ctx, points, progress, width, color, glow) {
  if (progress <= 0) return;
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  ctx.save();
  ctx.beginPath();
  points.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineJoin = 'round';
  ctx.setLineDash([length * smooth(progress), length * 2]);
  if (glow > 0) {
    ctx.strokeStyle = `rgba(255,205,90,${0.16 * glow})`;
    for (const spread of [18, 11]) {
      ctx.lineWidth = spread;
      ctx.stroke();
    }
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,240,190,${0.5 + 0.4 * clamp(glow)})`;
  ctx.lineWidth = width * 0.35;
  ctx.stroke();
  ctx.restore();
}
