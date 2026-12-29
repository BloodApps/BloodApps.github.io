// On the way to BloodRunner the window fills with blood. The page of BloodRunner starts with the same color and lets
// the blood drain when its address ends in #blood-in. Without this file the links simply work as links.

import { dice, drawCell } from './paint.js';

const HOME = 'https://bloodapps.github.io/BloodRunner/';
const FULL = '#a80a20'; // The color of the whole window at the end. BloodRunner starts with it, so change it there too.
const SURFACE = '#d0112b';
const TIME = 1200;
const still = matchMedia('(prefers-reduced-motion: reduce)');
let canvas;

function clear() {
  canvas?.remove();
  canvas = null;
}

function fill(done) {
  canvas = document.createElement('canvas');
  canvas.className = 'flood';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const own = canvas; // It is gone when someone has come back in the meantime.
  const wide = innerWidth, tall = innerHeight;
  const sharp = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(wide * sharp);
  canvas.height = Math.round(tall * sharp);
  const page = canvas.getContext('2d');
  page.scale(sharp, sharp);

  // Many cells at the surface, few below. They end above the window, so that only the plain color is left.
  const deep = Math.min(360, tall * 0.5);
  const size = Math.min(30, Math.max(15, wide / 48));
  const next = dice(9);
  const cells = Array.from({ length: Math.round(Math.min(420, (wide * deep) / (size * size * 1.5))) }, () => {
    const near = next();
    return { x: next() * (wide + 80) - 40, y: next() ** 1.8 * deep, near, r: size * (0.6 + near * 0.6), turn: next(), spin: (next() - 0.5) * 1.4, lean: next() * 6.28, up: next() * 40 };
  }).sort((a, b) => a.near - b.near);
  const wave = (x, t) => 14 * Math.sin(x * 0.007 + t * 5) + 8 * Math.sin(x * 0.017 - t * 7);

  let first = 0;
  const draw = (now) => {
    if (canvas !== own) return;
    first ||= now;
    const part = Math.min(1, (now - first) / TIME);
    const t = part * TIME / 1000;
    if (part === 1) {
      page.fillStyle = FULL;
      page.fillRect(0, 0, wide, tall);
      requestAnimationFrame(done); // The full window has to be visible once.
      return;
    }
    const rise = part * part * (3 - 2 * part) * 0.75 + part * 0.25;
    const level = tall + 45 - rise * (tall + deep + 90);
    page.clearRect(0, 0, wide, tall);
    page.beginPath();
    page.moveTo(0, tall);
    for (let x = 0; x <= wide + 12; x += 12) page.lineTo(x, level + wave(x, t));
    page.lineTo(wide + 12, tall);
    const color = page.createLinearGradient(0, level, 0, level + deep);
    color.addColorStop(0, SURFACE);
    color.addColorStop(1, FULL);
    page.fillStyle = color;
    page.fill();
    for (const c of cells) {
      const y = level + c.y + wave(c.x, t) * (1 - c.y / deep) - 4 - c.up * part;
      if (y > -40 && y < tall + 40) drawCell(page, c.x, y, c.r, c.turn + c.spin * t, c.lean);
    }
    // Cells that are further down fade into the color.
    page.globalCompositeOperation = 'source-atop';
    const fade = page.createLinearGradient(0, level, 0, level + deep - 40);
    fade.addColorStop(0, `${FULL}00`);
    fade.addColorStop(0.6, `${FULL}a0`);
    fade.addColorStop(1, FULL);
    page.fillStyle = fade;
    page.fillRect(0, 0, wide, tall);
    page.globalCompositeOperation = 'source-over';
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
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
    event.preventDefault();
    if (canvas) return;
    let gone = false;
    const go = () => {
      if (gone || !canvas) return;
      gone = true;
      location.href = `${HOME}#blood-in`;
      setTimeout(clear, 8000); // If the next page does not come, this one is needed again.
    };
    fill(go);
    setTimeout(go, TIME + 800); // Also when the browser draws nothing
  });
}

// With the back button the page returns as it was left: full of blood.
addEventListener('pageshow', (event) => {
  if (event.persisted) clear();
});
