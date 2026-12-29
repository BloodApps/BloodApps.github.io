// Moves the blood bags, the blood in the tubes and the red cells. paint.js draws them.
// A bag is a pendulum, and the blood in it follows with a delay. Blood flows all the time, until someone pauses it.
// The page is complete without this file: style.css then draws simple bags.

import { PORTS, dice, drawBag, drawCell, drawTube, follow, open } from './paint.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const canvasIn = (parent, name) => {
  const canvas = document.createElement('canvas');
  canvas.className = name;
  canvas.setAttribute('aria-hidden', 'true');
  parent.prepend(canvas);
  return canvas;
};

const rack = document.querySelector('.rack');
const line = document.querySelector('.line');
const steps = [...document.querySelectorAll('.step')];
let sharp = 1; // Canvas pixels for each CSS pixel

const bags = [...document.querySelectorAll('.bag')].map((element, i) => {
  const step = steps.indexOf(element);
  const fill = Number(element.style.getPropertyValue('--fill'));
  const tip = document.createElement('span');
  tip.className = 'tip';
  element.append(tip);
  return {
    element,
    home: step < 0 ? rack : line,
    fill,
    open: step >= 0 ? [1, 1] : i === 0 ? [1, 0] : [0, 0], // Which of the two ports have a tube
    wall: step < 0 ? (fill ? [0.68, 0.2, 0.04] : [0.5, 0.3, 0.08]) : [0.2, 0.0, 0.03],
    seed: i * 1.7,
    angle: still.matches ? 0 : [0.13, 0.1, 0.16][i % 3] * (step < 0 ? 1 : 0.4), speed: 0, // The bag
    tilt: 0, tiltSpeed: 0, // The surface of the blood
    turn: 0, turnSpeed: 0, // Around the hook
    wave: 0,
    moving: true,
  };
});
const chain = bags.filter((bag) => bag.home === line);

function moveBag(bag, dt) {
  const force = -9 * Math.sin(bag.angle) - 1.6 * bag.speed;
  bag.speed += force * dt;
  bag.angle = clamp(bag.angle + bag.speed * dt, -0.3, 0.3);
  // Blood wants to stay where it is, so its surface tilts against the push.
  bag.tiltSpeed += (-(bag.tilt - force * 0.11) * 70 - bag.tiltSpeed * 2.4) * dt;
  bag.tilt = clamp(bag.tilt + bag.tiltSpeed * dt, -0.35, 0.35);
  bag.turnSpeed += (-bag.turn * 22 - bag.turnSpeed * 1.9) * dt;
  bag.turn = clamp(bag.turn + bag.turnSpeed * dt, -0.5, 0.5);
  bag.wave += (clamp(Math.abs(bag.tiltSpeed) * 0.05, 0, 0.035) - bag.wave) * Math.min(1, dt * 3);
  bag.moving = Math.abs(bag.angle) + Math.abs(bag.speed) + Math.abs(bag.tilt) + Math.abs(bag.tiltSpeed) * 0.3 + Math.abs(bag.turn) + Math.abs(bag.turnSpeed) > 0.012;
}

function showBag(bag) {
  bag.element.style.transform = `perspective(60rem) rotate(${bag.angle}rad) rotateY(${bag.turn}rad)`;
  if (bag.canvas) drawBag(bag.canvas, bag, time, flowed);
}

/** Where the end of a port is, from the upper left corner of the bag's own box. The bag turns around the rail. */
function port(bag, side) {
  const [px, below] = PORTS[side];
  const py = bag.canvas ? below : 1.48; // The simple bags have no ports.
  const pivot = bag.pivot;
  const x = (px * bag.width) / 2 * Math.cos(bag.turn);
  const y = bag.drop + ((py + 1.5) * bag.width) / 2 - pivot;
  const cos = Math.cos(bag.angle), sin = Math.sin(bag.angle);
  return { x: bag.width / 2 + x * cos - y * sin, y: pivot + x * sin + y * cos, down: [-sin, cos] };
}

/* ---------- The tube from the first bag to the red cells ---------- */

const plasma = document.querySelector('.plasma');
const cells = document.querySelector('.cells');
const tube = canvasIn(plasma, 'tube');
let lane;
let stale = false; // The window has moved, and only what is in it has been drawn.

function setSize(canvas, left, top, width, height, scale = sharp) {
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.scale = scale;
}

function measureTube() {
  const area = plasma.getBoundingClientRect();
  const text = document.querySelector('.app-text').getBoundingClientRect();
  const picture = document.querySelector('.app img').getBoundingClientRect();
  const [first] = bags;
  const hung = rack.getBoundingClientRect();
  const wide = picture.left > text.right;
  const width = wide ? 20 : 15;
  // Between text and picture, or along the right edge of a narrow window
  const x = wide ? (text.right + picture.left) / 2 : area.width - width * 0.62;
  const left = hung.left - rack.scrollLeft + first.element.offsetLeft;
  const top = hung.top - area.top + first.element.offsetTop;
  lane = { wide, width, x, left, top };
  const from = Math.max(0, Math.min(x, left) - 90);
  const above = top + first.drop + first.width * 1.45;
  Object.assign(lane, { from, above });
  setSize(tube, from, above, Math.min(area.width, Math.max(x, left + first.width) + 90) - from, area.height + 40 - above);
}

function showTube() {
  stale = false;
  const bag = bags[0];
  const end = port(bag, 0);
  const x = lane.left + end.x - lane.from;
  const y = lane.top + end.y - lane.above;
  const goal = lane.x - lane.from;
  const swing = bag.angle * 200;
  const bottom = tube.height / tube.scale;
  const [dx, dy] = end.down;
  const path = lane.wide
    ? [[x, y, x + dx * 110, y + dy * 110, goal + swing, y + 40, goal + swing * 0.4, y + 210], [goal + swing * 0.4, y + 210, goal - swing * 0.2, y + 380, goal, bottom - 260, goal, bottom]]
    : [[x, y, x + dx * 60, y + dy * 70, goal, y - 10, goal, y + 110], [goal, y + 110, goal, y + 200, goal, bottom - 100, goal, bottom]];
  const page = tube.getContext('2d');
  page.setTransform(1, 0, 0, 1, 0, 0);
  page.clearRect(0, 0, tube.width, tube.height);
  page.scale(tube.scale, tube.scale);
  const offset = tube.getBoundingClientRect().top;
  drawTube(page, follow(path), lane.width, flowed * 52, -offset, innerHeight - offset);
}

/* ---------- From step to step ---------- */

const loops = canvasIn(line, 'loops');
let hung = [];

function measureLoops() {
  loops.style.width = 0; // Its old width must not count.
  const box = line.getBoundingClientRect();
  const scrolls = getComputedStyle(line).overflowX === 'auto' && line.scrollWidth > line.clientWidth;
  // People without a mouse need to reach the steps on the right.
  if (scrolls) Object.assign(line, { tabIndex: 0, role: 'region', ariaLabel: 'How your change gets in' });
  else for (const name of ['tabindex', 'role', 'aria-label']) line.removeAttribute(name);
  const left = scrolls ? 0 : -box.left;
  const first = chain[0];
  const top = first.drop + first.width * 1.45;
  const list = first.element.parentElement;
  hung = chain.map((bag) => ({ x: list.offsetLeft + bag.element.offsetLeft - left, y: list.offsetTop + bag.element.offsetTop - top }));
  setSize(loops, left, top, scrolls ? line.scrollWidth : innerWidth, line.offsetHeight - top);
  loops.wide = !scrolls;
}

function showLoops() {
  const page = loops.getContext('2d');
  page.setTransform(1, 0, 0, 1, 0, 0);
  page.clearRect(0, 0, loops.width, loops.height);
  page.scale(loops.scale, loops.scale);
  const width = loops.width / loops.scale;
  const at = (i, side) => {
    const end = port(chain[i], side);
    return { ...end, x: end.x + hung[i].x, y: end.y + hung[i].y };
  };
  const thick = 16;
  const sag = 78;
  const parts = [];
  const start = at(0, 0);
  parts.push([[-20, start.y + 34, start.x * 0.45, start.y + 46, start.x + start.down[0] * 60, start.y + 66, start.x, start.y]]);
  for (let i = 0; i < chain.length - 1; i++) {
    const a = at(i, 1), b = at(i + 1, 0);
    parts.push([[a.x, a.y, a.x + a.down[0] * sag, a.y + sag, b.x + b.down[0] * sag, b.y + sag, b.x, b.y]]);
  }
  const last = at(chain.length - 1, 1);
  parts.push([[last.x, last.y, last.x + last.down[0] * 60, last.y + 66, (last.x + width) / 2, last.y + 50, width + 20, last.y + 30]]);
  parts.forEach((path, i) => drawTube(page, follow(path), thick, flowed * 46 + i * 31, -Infinity, Infinity, '#5c091650'));
}

/* ---------- The red cells below the plasma ---------- */

const POINTS = 40;
const surface = document.querySelector('.surface');
const [coat, red] = surface.children;
const high = new Float32Array(POINTS + 1);
const fast = new Float32Array(POINTS + 1);
const crowd = canvasIn(cells, 'crowd');
const ABOVE = 60; // How far the canvas reaches over the surface
let swimmers = [];

function moveSurface(dt) {
  let energy = 0;
  for (let i = 0; i <= POINTS; i++) {
    const pull = (high[Math.max(0, i - 1)] + high[Math.min(POINTS, i + 1)]) / 2 - high[i];
    fast[i] += (pull * 420 - high[i] * 9 - fast[i] * 1.5) * dt;
  }
  for (let i = 0; i <= POINTS; i++) {
    high[i] = clamp(high[i] + fast[i] * dt, -13, 13);
    energy += Math.abs(high[i]) + Math.abs(fast[i]) * 0.1;
  }
  return energy > 3;
}

function showSurface() {
  const outline = (base, share) => {
    let d = `M0 40V${base + high[0] * share}`;
    for (let i = 0; i < POINTS; i++) {
      const step = 100 / POINTS;
      const middle = (high[i] + high[i + 1]) / 2;
      d += `Q${i * step} ${base + high[i] * share} ${(i + 0.5) * step} ${base + middle * share}`;
    }
    return `${d}L100 ${base + high[POINTS] * share}V40Z`;
  };
  coat.setAttribute('d', outline(8, 1));
  red.setAttribute('d', outline(27, 0.85));
}

function measureCrowd() {
  const width = cells.clientWidth;
  const deep = clamp(width * 0.17, 150, 250);
  setSize(crowd, 0, -ABOVE, width, deep + ABOVE + 30, Math.min(sharp, 1.5));
  if (crowd.deep === deep && crowd.wide === width) return;
  Object.assign(crowd, { deep, wide: width });
  const next = dice(3);
  const size = clamp(width / 62, 13, 21);
  // Dense at the surface, single cells further down. The ones in front are larger and drawn last.
  const count = Math.round((width * deep) / (size * size * 1.05));
  swimmers = Array.from({ length: count }, () => {
    const near = next();
    return {
      x: next() * (width + 120) - 60,
      y: next() ** 1.9 * deep,
      near,
      size: size * (0.62 + near * 0.62),
      turn: next(),
      spin: (next() - 0.5) * 0.09,
      lean: (next() - 0.5) * 1.6,
      phase: next() * 6.28,
      vx: 0, vy: 0, dx: 0, dy: 0,
    };
  }).sort((a, b) => a.near - b.near);
  crowd.middle = swimmers[count >> 1];
}

function moveCrowd(dt) {
  let moving = false;
  for (const s of swimmers) {
    if (!s.vx && !s.vy && !s.dx && !s.dy) continue;
    s.vx -= (s.dx * 5 + s.vx * 2.6) * dt;
    s.vy -= (s.dy * 5 + s.vy * 2.6) * dt;
    s.dx += s.vx * dt;
    s.dy += s.vy * dt;
    s.turn += s.vx * dt * 0.004;
    if (Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.dx) + Math.abs(s.dy) < 0.4) s.vx = s.vy = s.dx = s.dy = 0;
    else moving = true;
  }
  return moving;
}

function showCrowd() {
  const page = crowd.getContext('2d');
  page.setTransform(1, 0, 0, 1, 0, 0);
  page.clearRect(0, 0, crowd.width, crowd.height);
  page.scale(crowd.scale, crowd.scale);
  // The red of the page (--blood) lies over what is further away.
  const veil = (color) => {
    page.globalCompositeOperation = 'source-atop';
    page.fillStyle = color;
    page.fillRect(0, 0, crowd.wide, crowd.deep + ABOVE + 30);
    page.globalCompositeOperation = 'source-over';
  };
  const span = crowd.wide + 120;
  for (const s of swimmers) {
    const x = ((((s.x + 60 + flowed * (5 + s.near * 9)) % span) + span) % span) - 60 + s.dx;
    const where = clamp((x / crowd.wide) * POINTS, 0, POINTS - 0.001);
    const i = Math.floor(where);
    const lift = high[i] + (high[i + 1] - high[i]) * (where - i);
    const depth = s.y / crowd.deep;
    const y = ABOVE - 8 + s.y + lift * (1 - depth) + Math.sin(flowed * 0.7 + s.phase) * 3 + s.dy;
    drawCell(page, x, y, s.size, s.turn + flowed * s.spin, s.lean);
    if (s === crowd.middle) veil('#d0112b59');
  }
  const fade = page.createLinearGradient(0, ABOVE + crowd.deep * 0.12, 0, ABOVE + crowd.deep);
  fade.addColorStop(0, '#d0112b00');
  fade.addColorStop(0.55, '#d0112b99');
  fade.addColorStop(1, '#d0112b');
  veil(fade);
}

/* ---------- Movement ---------- */

const button = document.querySelector('.pause');
const views = new Map([[rack, true], [plasma, true], [cells.querySelector('.surface'), false], [crowd, false], [line, false]]);
const inView = (element) => views.get(element);
let ready = false; // The pictures are loaded.
let paused = false;
let running = 0;
let last = 0;
let time = 0;
let flowed = 4; // How long the blood has been flowing, in seconds of an even flow
let count = 0;
let slow = 0; // Seconds of slow pictures

function frame(now) {
  const real = last ? (now - last) / 1000 : 0.016;
  const passed = Math.min(0.05, real);
  last = now;
  time += passed;
  count++;
  const flows = ready && !paused;
  // The blood comes in gentle beats.
  if (flows) flowed += passed * (0.72 + 0.75 * Math.exp(-(((time % 1.25) - 0.25) ** 2) / 0.03));

  let waves = false;
  const parts = 4;
  for (let i = 0; i < parts; i++) {
    for (const bag of bags) if (bag.moving && inView(bag.home)) moveBag(bag, passed / parts);
    waves = moveSurface(passed / parts);
  }
  const pushed = moveCrowd(passed);
  const swings = (home) => inView(home) && bags.some((bag) => bag.home === home && bag.moving);
  const top = swings(rack), low = swings(line);
  bags.forEach((bag, i) => {
    if (!inView(bag.home)) return;
    // The cells in a bag that hangs still drift so slowly that every third picture is enough.
    if (bag.moving || (flows && bag.fill && (count + i) % 3 === 0)) showBag(bag);
  });
  if (stale || top || (flows && inView(plasma))) showTube();
  if (low || (flows && inView(line))) showLoops();
  if (waves) showSurface();
  if (inView(crowd) && (waves || pushed || flows)) showCrowd();

  // Too much for this computer: first fewer pixels, then a still picture.
  slow = Math.max(0, slow + (real > 0.045 ? Math.min(real, 1) : -2 * real));
  if (slow > 1.5) {
    slow = 0;
    if (sharp > 1) {
      limit = 1;
      rest();
    } else if (flows) setPaused(true);
  }
  const alive = top || low || waves || pushed || (flows && [plasma, crowd, line].some(inView));
  running = alive && !document.hidden ? requestAnimationFrame(frame) : 0;
}

function wake() {
  if (running || still.matches) return;
  last = 0;
  running = requestAnimationFrame(frame);
}

function setPaused(value) {
  paused = value;
  button.classList.toggle('paused', paused);
  button.ariaLabel = paused ? 'Play animation' : 'Pause animation';
  wake();
}
button.addEventListener('click', () => {
  slow = 0;
  setPaused(!paused);
  document.documentElement.toggleAttribute('data-calm', paused); // Someone wants less motion, see fill.js.
});

let limit = 2;

/** Measures everything and draws one still picture. */
function rest() {
  sharp = Math.min(devicePixelRatio || 1, limit);
  for (const bag of bags) {
    bag.width = bag.element.offsetWidth;
    bag.drop = bag.element.offsetHeight - bag.width * 1.5;
    bag.pivot = parseFloat(getComputedStyle(bag.element).transformOrigin.split(' ')[1]);
    if (!bag.canvas) continue;
    bag.canvas.width = Math.round(bag.canvas.offsetWidth * sharp);
    bag.canvas.height = Math.round(bag.canvas.offsetHeight * sharp);
  }
  measureTube();
  measureLoops();
  measureCrowd();
  bags.forEach(showBag);
  showTube();
  showLoops();
  showSurface();
  showCrowd();
}

// Called again when the browser takes the graphics away, for example after a driver problem. Then style.css draws the bags.
function changed(ok) {
  ready = true;
  button.hidden = still.matches;
  for (const bag of bags) {
    bag.canvas?.remove();
    bag.canvas = null;
    if (ok) {
      bag.canvas = document.createElement('canvas');
      bag.element.prepend(bag.canvas);
    }
    bag.element.classList.toggle('drawn', ok);
  }
  rest();
  wake();
}

rest();
wake();
open(changed).catch((error) => console.warn('No pictures of blood:', error));
new ResizeObserver(rest).observe(plasma);
new ResizeObserver(rest).observe(line);
addEventListener('resize', rest);
document.fonts?.ready.then(rest);
document.addEventListener('visibilitychange', wake);
const watch = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) views.set(target, isIntersecting);
  wake();
});
for (const element of views.keys()) watch.observe(element);

rack.addEventListener('scroll', () => {
  measureTube();
  showTube();
  tube.style.opacity = rack.scrollLeft > bags[0].width / 3 ? 0 : 1;
}, { passive: true });
rack.addEventListener('focusin', (event) => event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
still.addEventListener('change', () => {
  button.hidden = still.matches || !ready;
  if (!still.matches) return wake();
  cancelAnimationFrame(running);
  running = 0;
  for (const bag of bags) bag.angle = bag.speed = bag.tilt = bag.tiltSpeed = bag.turn = bag.turnSpeed = bag.wave = 0;
  high.fill(0);
  fast.fill(0);
  for (const s of swimmers) s.vx = s.vy = s.dx = s.dy = 0;
  rest();
});

// The pointer pushes the bags and the red cells.
addEventListener('pointermove', (event) => {
  if (still.matches) return;
  const push = clamp(event.movementX || 0, -30, 30);
  const lift = clamp(event.movementY || 0, -30, 30);
  for (const bag of bags) {
    if (!inView(bag.home)) continue;
    const box = bag.element.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) continue;
    const lever = (event.clientY - box.top) / box.height;
    bag.speed -= push * 0.0042 * lever;
    bag.turnSpeed += push * 0.006 * (event.clientX < (box.left + box.right) / 2 ? -1 : 1);
    bag.moving = true;
    wake();
  }
  if (!inView(crowd)) return;
  const area = crowd.getBoundingClientRect();
  const y = event.clientY - area.top - ABOVE;
  if (y < -70 || y > crowd.deep) return;
  if (Math.abs(y) < 70) fast[clamp(Math.round((event.clientX / innerWidth) * POINTS), 0, POINTS)] += clamp(lift * 4 + Math.abs(push) * 2, -60, 60);
  const span = crowd.wide + 120;
  for (const s of swimmers) {
    const x = ((((s.x + 60 + flowed * (5 + s.near * 9)) % span) + span) % span) - 60 + s.dx;
    const force = Math.max(0, 1 - Math.hypot(x - event.clientX, s.y + s.dy - y) / 110);
    s.vx += push * 5 * force;
    s.vy += lift * 5 * force;
  }
  wake();
}, { passive: true });

let scrolled = scrollY;
addEventListener('scroll', () => {
  const by = clamp(scrollY - scrolled, -80, 80);
  scrolled = scrollY;
  stale = true;
  if (!running) showTube();
  if (still.matches) return;
  const top = cells.getBoundingClientRect().top;
  if (top > 0 && top < innerHeight) {
    for (let i = 0; i <= POINTS; i++) fast[i] += by * 0.35 * Math.sin(i * 0.32 + scrollY * 0.004);
    wake();
  }
}, { passive: true });
