// On the way to BloodRunner the window fills with blood. The page of BloodRunner starts with the same color and lets
// the blood drain when its address ends in #blood-in. Without this file the links simply work as links.

import { liquid } from './liquid.js';

const HOME = 'https://bloodapps.github.io/BloodRunner/';
const FULL = '#a80a20'; // The color of the whole window at the end. BloodRunner starts with it, so change it there too.
const TIME = 1500;
const POINTS = 96;
const still = matchMedia('(prefers-reduced-motion: reduce)');
let canvas, painter;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The same numbers every time. */
function dice(seed) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** Works out where the blood is. `part` runs from 0 (empty window) to 1 (full). */
export function flood(wide, tall) {
  const next = dice(77);
  const unit = Math.min(190, Math.max(95, wide / 7));
  const line = new Float32Array(POINTS + 1);
  const waves = Math.ceil(wide / 260) + 1;
  const surges = Array.from({ length: waves }, (_, i) => ({
    x: ((i + 0.15 + next() * 0.7) / waves) * wide, wide: unit * (0.9 + next() * 0.9), high: tall * (0.07 + next() * 0.17), phase: next() * 6.28,
  }));
  const height = (x, t) => {
    const s = t / (TIME / 1000);
    const rise = 0.2 * s + 0.8 * s * s * (2.6 - 1.6 * s);
    let y = tall + 70 - rise * (tall + 230);
    for (const g of surges) y -= g.high * Math.exp(-(((x - g.x) / g.wide) ** 2)) * Math.sin(Math.min(Math.PI, s * 3.4)) * (0.75 + 0.35 * Math.sin(t * 5 + g.phase));
    return y + 9 * Math.sin(x / unit * 2.1 + t * 6) + 5 * Math.sin(x / unit * 4.7 - t * 8);
  };

  // Strings of blood that are thrown up. Their front is faster than their end, so they get thin and tear into beads.
  const gravity = tall * 3.6;
  const LINKS = 22;
  const strings = [];
  const throwOne = (x, when, power) => {
    const lean = (next() - 0.5) * wide * 0.16 + (x / wide - 0.5) * 60;
    const thick = unit * (0.05 + next() ** 2 * 0.085) * (0.8 + power * 0.4);
    strings.push({ x, when, lean, thick, speed: tall * (1.5 + power * 1.75), bend: (next() - 0.5) * unit * 0.5, bead: 0.75 + next() * 0.8, seed: next() * 6.28,
      links: Array.from({ length: LINKS }, () => [next() < 0.5 ? next() * 0.35 : 0.7 + next() * 1.3, next() - 0.5, next() - 0.5]) });
  };
  for (const g of surges) {
    const many = 4 + Math.floor(next() * 4);
    for (let i = 0; i < many; i++) throwOne(g.x + (next() - 0.5) * g.wide * 1.9, next() ** 1.3 * 0.75, next());
  }
  const balls = new Float32Array(strings.length * LINKS * 6);

  const at = (part) => {
    const t = part * TIME / 1000;
    for (let i = 0; i <= POINTS; i++) line[i] = height((i / POINTS) * wide, t);
    let count = 0;
    for (const s of strings) {
      const age = t - s.when;
      if (age <= 0) continue;
      const from = height(s.x, s.when) + unit * 0.12;
      for (let i = 0; i < LINKS; i++) {
        const u = i / (LINKS - 1);
        const [large, aside, ahead] = s.links[i];
        const v = s.speed * (0.42 + 0.58 * u + ahead * 0.03);
        const y = from - v * age + (gravity * age * age) / 2;
        const x = s.x + s.lean * age * (0.3 + u) + s.bend * Math.sin(u * 3 + s.seed) * age * 2 + aside * age * age * unit * 0.5;
        const under = (y - height(x, t)) / unit;
        if (under > 0.35) continue;
        // Thick at the foot, thin above, a bead at the tip. Later the string gathers in some beads, and the rest is gone.
        const thin = 1 / (1 + age * 1.5);
        const torn = smooth(0.08, 0.42, age);
        const beads = 1 - torn + torn * large;
        let r = s.thick * ((1 - u) ** 2 * 1.9 + 0.42 * beads) * thin;
        if (i === LINKS - 1) r = s.thick * s.bead;
        r *= 1 - 0.7 * smooth(-0.05, 0.35, under); // What is back in the blood gets lost in it.
        const vy = -v + gravity * age, vx = s.lean;
        const long = Math.hypot(vx, vy) || 1;
        balls.set([x, y, r, 1 + Math.min(0.9, long / tall * 0.35) * (i === LINKS - 1 ? 0.35 : 1), vx / long, vy / long], count++ * 6);
      }
    }
    const flat = smooth(0.8, 0.98, part);
    return { line, balls, count, time: 3 + t * 1.3, unit, soft: unit * 0.2, top: height(wide / 2, t), calm: [tall * 0.75, tall * 1.5, flat], shadow: 1 - flat };
  };
  return at;
}

function clear() {
  painter?.end();
  canvas?.remove();
  canvas = painter = null;
}

function fill(done) {
  canvas = document.createElement('canvas');
  canvas.className = 'flood';
  canvas.setAttribute('aria-hidden', 'true');
  painter = liquid(canvas);
  if (!painter) return false;
  document.body.append(canvas);
  const own = canvas; // It is gone when someone has come back in the meantime.
  const width = innerWidth, height = innerHeight;
  const at = flood(width, height);
  const scale = Math.min(devicePixelRatio || 1, 1.5, 1600 / width);
  let first = 0;
  const draw = (now) => {
    if (canvas !== own) return;
    first ||= now;
    const part = Math.min(1, (now - first) / TIME);
    painter.draw({ width, height, scale, ...at(part) });
    if (part < 1) return requestAnimationFrame(draw);
    canvas.style.background = FULL;
    requestAnimationFrame(done); // The full window has to be visible once.
  };
  requestAnimationFrame(draw);
  return true;
}

for (const link of document.querySelectorAll(`a[href="${HOME}"]`)) {
  // Loads the next page as soon as someone is about to go there.
  const prepare = () => {
    if (document.querySelector('link[rel=prefetch]')) return;
    const early = document.createElement('link');
    early.rel = 'prefetch';
    early.href = HOME;
    document.head.append(early);
  };
  link.addEventListener('pointerenter', prepare);
  link.addEventListener('focus', prepare);

  link.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (still.matches || 'calm' in document.documentElement.dataset) return;
    if (canvas) return event.preventDefault();
    let gone = false;
    const go = () => {
      if (gone || !canvas) return;
      gone = true;
      location.href = `${HOME}#blood-in`;
      setTimeout(clear, 8000); // If the next page does not come, this one is needed again.
    };
    if (!fill(go)) return clear(); // Without the picture the link is a plain link.
    event.preventDefault();
    setTimeout(go, TIME + 800); // Also when the browser draws nothing
  });
}

// With the back button the page returns as it was left: full of blood.
addEventListener('pageshow', (event) => {
  if (event.persisted) clear();
});
