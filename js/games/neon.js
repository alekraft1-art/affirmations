import * as audio from '../audio.js';
import {
  ROUNDED, clamp, createCanvas, createFinale, createGlowText, createStage,
  drawGlowText, layoutPhrase, lerp, random,
} from './common.js';

// Feel lives here. Index is rep - 1.
const REPS = [
  { taps: 12, drain: 1.0, finished: 0 },
  { taps: 8, drain: 0.7, finished: 0 },
  { taps: 4, drain: 0.4, finished: 0.25 },
];
const HOLD = 0.5;          // fully lit once charged
const DARK_BEAT = 0.5;     // darkness before the finale
const FINALE_FLICKER = 1;

// [seconds, brightness] steps as a finished chunk sputters out.
const SPUTTER = [[0.05, 0.1], [0.07, 0.8], [0.06, 0], [0.09, 0.5], [0.05, 0.05], [0.04, 0.3], [0.12, 0]];

export function start(container, { affirmation, rep, color, onFirstInput }, onComplete) {
  const rules = REPS[rep - 1];
  const chunks = affirmation.chunks.map(() => ({
    sprite: null, brightness: 0, target: 0, timer: 0, finished: false,
  }));

  let phase = 'charging';  // charging → holding → sputtering → (next | dark → flickering → lit)
  let time = 0;            // seconds in the current phase
  let current = 0;
  let charge = 0;
  let touched = false;
  let wall;
  let litWall;
  let stopHum = null;

  const finale = createFinale(onComplete);
  const button = createSwitch(container, tap);
  const stage = createStage(container, { layout, frame });

  function layout({ width, height, scale }) {
    const phrase = layoutPhrase(affirmation.chunks, { width, height, family: ROUNDED, weight: 300 });
    chunks.forEach((chunk, i) => {
      chunk.sprite = createGlowText(phrase.chunks[i], {
        ...phrase, scale, core: '#fff0f8', glow: color,
      });
    });
    wall = drawWall(width, height, scale);
    litWall = drawLitWall(width, height, color);
  }

  function setPhase(next) {
    phase = next;
    time = 0;
  }

  function tap() {
    audio.click();
    if (!touched) {
      touched = true;
      onFirstInput?.();
    }
    if (phase !== 'charging') return;
    charge += 1;
    if (charge >= rules.taps) {
      charge = rules.taps;
      audio.crackle();
      setPhase('holding');
    } else {
      spark(chunks[current], charge / rules.taps); // every tap visibly does something
    }
  }

  /** One flicker: brighter and longer the closer the chunk is to full charge. */
  function spark(chunk, level) {
    chunk.target = lerp(0.2, 0.95, level) * random(0.7, 1);
    chunk.timer = random(0.03, 0.15) + (level > 0.75 ? random(0.1, 0.4) * level : 0);
    audio.crackle(lerp(0.4, 1, level));
  }

  function flicker(chunk, level, dt) {
    chunk.timer -= dt;
    if (chunk.timer > 0) return;
    const perSecond = 14 * level ** 1.3;
    if (Math.random() < 1 - Math.exp(-perSecond * dt)) spark(chunk, level);
    else chunk.target = level * 0.07;   // a faint warmth between flickers
  }

  function update(dt) {
    time += dt;
    const active = chunks[current];

    if (phase === 'charging') {
      charge = Math.max(0, charge - rules.drain * dt);
      flicker(active, charge / rules.taps, dt);
    } else if (phase === 'holding') {
      active.target = 1;
      if (time >= HOLD) setPhase('sputtering');
    } else if (phase === 'sputtering') {
      let t = time;
      const step = SPUTTER.find(([length]) => (t -= length) < 0);
      if (step) {
        if (step[1] > 0.2 && active.target !== step[1]) audio.crackle(0.7);
        active.target = step[1];
      } else {
        active.target = 0;
        active.finished = true;
        charge = 0;
        if (current < chunks.length - 1) {
          current += 1;
          setPhase('charging');
        } else {
          button.hide();
          setPhase('dark');
        }
      }
    } else if (phase === 'dark') {
      if (time >= DARK_BEAT) setPhase('flickering');
    } else if (phase === 'flickering') {
      for (const chunk of chunks) flicker(chunk, clamp(0.35 + time * 0.6), dt);
      if (time >= FINALE_FLICKER) {
        stopHum = audio.hum();
        setPhase('lit');
      }
    }

    for (const chunk of chunks) {
      if (phase === 'lit') chunk.target = 1;
      const rest = chunk.finished && phase !== 'lit' ? rules.finished : 0;
      const target = Math.max(chunk.target, rest);
      // Gas lights almost instantly and dies a touch slower.
      const speed = target > chunk.brightness ? 60 : 28;
      chunk.brightness += (target - chunk.brightness) * (1 - Math.exp(-speed * dt));
    }
    button.setCharge(phase === 'charging' || phase === 'holding' ? charge / rules.taps : 0);
  }

  function frame(ctx, dt) {
    update(dt);
    const bloom = phase === 'lit' ? finale.update(dt) : 0;
    const { width, height } = stage;
    ctx.drawImage(wall, 0, 0, width, height);

    const total = chunks.reduce((sum, chunk) => sum + chunk.brightness, 0) / chunks.length;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(total * 0.75 + bloom * 0.25);
    ctx.drawImage(litWall, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    for (const chunk of chunks) drawGlowText(ctx, chunk.sprite, chunk.brightness, bloom * 0.6);
  }

  return {
    destroy() {
      stopHum?.();
      stage.destroy();
      button.destroy();
    },
  };
}

function createSwitch(container, onTap) {
  const el = document.createElement('button');
  el.className = 'neon-switch';
  el.setAttribute('aria-label', 'Switch');
  // Any finger counts, so two thumbs can alternate.
  el.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    el.classList.add('down');
    onTap();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    el.addEventListener(type, () => el.classList.remove('down'));
  }
  // Keyboard and VoiceOver activation arrives as a click with no pointer.
  el.addEventListener('click', (event) => { if (event.detail === 0) onTap(); });
  container.append(el);
  return {
    setCharge: (level) => el.style.setProperty('--charge', level.toFixed(2)),
    hide: () => el.classList.add('off'),
    destroy: () => el.remove(),
  };
}

function traceBricks(ctx, width, height) {
  const w = 58;
  const h = 22;
  ctx.beginPath();
  for (let row = 0; row * h < height; row++) {
    const y = row * h + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    for (let x = row % 2 ? w / 2 : 0; x < width; x += w) {
      ctx.moveTo(x + 0.5, y);
      ctx.lineTo(x + 0.5, y + h);
    }
  }
  ctx.stroke();
}

function drawWall(width, height, scale) {
  const { canvas, ctx } = createCanvas(width, height, scale);
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  traceBricks(ctx, width, height);
  return canvas;
}

/** The same bricks caught in the sign's light, faded in as the tubes brighten. */
function drawLitWall(width, height, color) {
  const { canvas, ctx } = createCanvas(width, height, 1);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = color;
  traceBricks(ctx, width, height);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-in';
  const light = ctx.createRadialGradient(width / 2, height * 0.42, 0, width / 2, height * 0.42, height * 0.5);
  light.addColorStop(0, '#000');
  light.addColorStop(0.5, 'rgba(0,0,0,0.4)');
  light.addColorStop(1, 'transparent');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}
