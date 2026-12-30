// Moves the blood bags, the blood in the tubes and the surface of the blood below. paint.js and liquid.js draw them.
// A bag is a pendulum, and the blood in it follows with a delay. Blood flows all the time, until someone pauses it.
// The page is complete without this file: style.css then draws simple bags.

import { liquid } from './liquid.js';
import { PORTS, drawBag, drawTube, follow, open, printLabel, through } from './paint.js';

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
    angle: still.matches ? 0 : [0.13, 0.1, 0.16][i % 3] * (step < 0 ? 1 : 0.4), speed: 0, // The bag
    label: element.querySelector('.label'),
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
  if (bag.canvas) drawBag(bag.canvas, bag, time);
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

/* ---------- The tube from the first bag to the blood below ---------- */

const plasma = document.querySelector('.plasma');
const below = document.querySelector('.deep');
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
  const more = document.querySelector('.app-more').getBoundingClientRect();
  const [first] = bags;
  const hung = rack.getBoundingClientRect();
  const wide = more.left > text.right;
  const width = wide ? 20 : 15;
  // Between the two columns, or along the right edge of a narrow window
  const x = wide ? (text.right + more.left) / 2 : area.width - width * 0.62;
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
let ropes = []; // From the left edge to the first step, from step to step, and to the right edge
let ropesMove = false;

/** A soft tube that bends, but never gets longer: points with a fixed distance, pulled down by their weight. */
function makeRope(curve, long) {
  const { points } = follow([curve], 2);
  const parts = clamp(Math.round(long / 10), 8, 36);
  const at = Float64Array.from({ length: 2 * (parts + 1) }, (_, k) => points[Math.round(((k >> 1) / parts) * (points.length - 1))][k % 2]);
  return { at, old: at.slice(), gap: long / parts, long };
}

/** The ends are { x, y, down }. The tube starts in the direction `down`. */
function moveRope({ at, old, gap }, from, to, dt, drag = 1.6) {
  const last = at.length / 2 - 1;
  const keep = Math.exp(-drag * dt);
  let moved = 0;
  for (let k = 0; k < at.length; k++) {
    const by = (at[k] - old[k]) * keep;
    moved = Math.max(moved, Math.abs(by));
    old[k] = at[k];
    at[k] += by + (k % 2 ? 1500 * dt * dt : 0);
  }
  const fixed = [];
  for (const [end, i, way] of [[from, 0, 1], [to, last, -1]]) {
    for (let k = 0; k < 2; k++) {
      const n = i + way * k;
      at[2 * n] = end.x + end.down[0] * gap * k;
      at[2 * n + 1] = end.y + end.down[1] * gap * k;
      fixed[n] = true;
    }
  }
  const hold = (i, j, long, share) => {
    const dx = at[2 * j] - at[2 * i], dy = at[2 * j + 1] - at[2 * i + 1];
    const now = Math.hypot(dx, dy) || 1;
    const a = fixed[i] ? 0 : 1, b = fixed[j] ? 0 : 1;
    if (!(a + b)) return;
    const by = ((now - long) / now / (a + b)) * share;
    at[2 * i] += dx * by * a;
    at[2 * i + 1] += dy * by * a;
    at[2 * j] -= dx * by * b;
    at[2 * j + 1] -= dy * by * b;
  };
  for (let round = 0; round < 24; round++) {
    // Plastic does not like to bend. In the last rounds only the length counts.
    if (round < 16) for (let k = 4; k < 2 * last - 2; k++) if (!fixed[k >> 1]) at[k] -= (at[k - 4] + at[k + 4] - 4 * (at[k - 2] + at[k + 2]) + 6 * at[k]) / 16;
    for (let i = 0; i < last; i++) hold(i, i + 1, gap, 1);
    for (let i = last - 1; i >= 0; i--) hold(i, i + 1, gap, 1);
  }
  return moved / dt > 3; // Pixels for each second
}

const stepPort = (i, side) => {
  const end = port(chain[i], side);
  return { ...end, x: end.x + hung[i].x, y: end.y + hung[i].y };
};
const endsOf = (i) => [i ? stepPort(i - 1, 1) : loops.ends[0], i < chain.length ? stepPort(i, 0) : loops.ends[1]];

/** A tube cannot give way for ever. When it is tight, it pulls at the bags. */
function pullBags() {
  ropes.forEach((rope, i) => {
    const [a, b] = endsOf(i);
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    const over = long - (rope.far + rope.long) / 2;
    if (over <= 0) return;
    const held = [chain[i - 1], chain[i]].filter(Boolean);
    const lever = held[0].width * 1.75;
    const apart = held.reduce((sum, bag) => sum + (bag === chain[i] ? -1 : 1) * bag.speed * lever, 0);
    for (const bag of held) {
      const way = bag === chain[i] ? 1 : -1;
      bag.angle += (way * over) / held.length / lever;
      if (apart > 0) bag.speed += (way * apart) / held.length / lever;
      bag.moving = true;
    }
  });
}

function moveRopes(dt) {
  pullBags();
  let moves = false;
  ropes.forEach((rope, i) => { moves = moveRope(rope, ...endsOf(i), dt) || moves; });
  return moves;
}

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
  const width = scrolls ? line.scrollWidth : innerWidth;
  setSize(loops, left, top, width, line.offsetHeight - top + (scrolls ? 0 : 60));

  // How long the tubes are follows from how they hang when the bags are at rest.
  const swing = chain.map((bag) => [bag.angle, bag.turn]);
  for (const bag of chain) bag.angle = bag.turn = 0;
  const [start, end] = [stepPort(0, 0), stepPort(chain.length - 1, 1)];
  loops.ends = [{ x: Math.min(-20, start.x - 260), y: start.y + 26, down: [1, 0.1] }, { x: Math.max(width + 20, end.x + 260), y: end.y + 26, down: [-1, 0.1] }];
  ropes = Array.from({ length: chain.length + 1 }, (_, i) => {
    const [a, b] = endsOf(i);
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const down = (p) => [p.x + p.down[0] * 60, p.y + p.down[1] * 60];
    const rope = makeRope([a.x, a.y, ...down(a), ...down(b), b.x, b.y], far + Math.min(58, 13000 / far)); // A long tube needs less to hang as low.
    rope.far = far;
    for (let k = 0; k < 260; k++) moveRope(rope, a, b, 0.012, 5);
    return rope;
  });
  chain.forEach((bag, i) => { [bag.angle, bag.turn] = swing[i]; });
}

function showLoops() {
  const page = loops.getContext('2d');
  page.setTransform(1, 0, 0, 1, 0, 0);
  page.clearRect(0, 0, loops.width, loops.height);
  page.scale(loops.scale, loops.scale);
  ropes.forEach(({ at }, i) => {
    const points = Array.from({ length: at.length / 2 }, (_, k) => [at[2 * k], at[2 * k + 1]]);
    drawTube(page, follow(through(points), 4, 6), 16, flowed * 46 + i * 31, -Infinity, Infinity, '#5c091650');
  });
}

/* ---------- The blood below the plasma ---------- */

const POINTS = 40;
const surface = document.querySelector('.surface');
const [coat, red] = surface.children;
const high = new Float32Array(POINTS + 1);
const fast = new Float32Array(POINTS + 1);
const pool = canvasIn(below, 'pool');
const ABOVE = 130; // How far the canvas reaches over the surface, for the drops
const DROPS = 48;
const level = new Float32Array(POINTS + 1); // The far edge of the surface
const front = new Float32Array(POINTS + 1);
const balls = new Float32Array(DROPS * 6);
let drops = [];
let painter = liquid(pool);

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

function measurePool() {
  const width = below.clientWidth;
  const deep = clamp(width * 0.22, 170, 330);
  Object.assign(pool, { deep, wide: width, band: clamp(width * 0.035, 26, 58) });
  pool.style.top = `${-ABOVE}px`;
  pool.style.width = `${width}px`;
  pool.style.height = `${deep + ABOVE}px`;
}

function throwDrop(x, power) {
  if (drops.length >= DROPS) drops.shift();
  drops.push({ x, y: ABOVE, vx: (Math.random() - 0.5) * 130, vy: -(120 + power * (0.5 + Math.random())), r: 3.5 + Math.random() ** 2 * 9 });
}

function moveDrops(dt) {
  drops = drops.filter((d) => {
    d.vy += 1100 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    if (d.y < ABOVE + 14 || d.vy < 0) return true;
    fast[clamp(Math.round((d.x / pool.wide) * POINTS), 0, POINTS)] += d.r * 6;
    return false;
  });
  return drops.length > 0;
}

function showPool() {
  if (!painter) return;
  for (let i = 0; i <= POINTS; i++) {
    const x = (i / POINTS) * pool.wide;
    level[i] = ABOVE - 21 + high[i] * 0.45 + 1.6 * Math.sin(x * 0.012 + flowed * 0.9);
    front[i] = ABOVE - 21 + pool.band + high[i] + 4 * Math.sin(x * 0.007 + flowed * 1.1) + 2 * Math.sin(x * 0.017 - flowed * 1.6);
  }
  drops.forEach((d, i) => {
    const long = Math.hypot(d.vx, d.vy) || 1;
    balls.set([d.x, d.y, d.r, 1 + Math.min(0.5, long / 1500), d.vx / long, d.vy / long], i * 6);
  });
  // Down to the red of the page (--blood)
  painter.draw({
    width: pool.wide, height: pool.deep + ABOVE, scale: Math.min(sharp, 1.5), line: level, front, balls, count: drops.length, time: flowed * 0.35,
    unit: clamp(pool.wide / 7, 90, 170), soft: 20, top: ABOVE - 21, plain: [0.8157, 0.0667, 0.1686], calm: [pool.deep * 0.25, pool.deep * 0.97, 0],
  });
}

pool.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  painter = null;
  pool.style.visibility = 'hidden'; // The plain surface is below it.
});
pool.addEventListener('webglcontextrestored', () => {
  painter = liquid(pool);
  pool.style.visibility = '';
  showPool();
});

/* ---------- Movement ---------- */

const button = document.querySelector('.pause');
const views = new Map([[rack, true], [plasma, true], [below.querySelector('.surface'), false], [pool, false], [line, false]]);
const inView = (element) => views.get(element);
/** A bag that has been pushed out of the window is not moved or drawn, so that more bags cost no more time. */
const seen = (bag) => inView(bag.home) && views.get(bag.element) !== false;
let ready = false; // The pictures are loaded.
let paused = false;
let running = 0;
let last = 0;
let time = 0;
let flowed = 4; // How long the blood has been flowing, in seconds of an even flow
let slow = 0; // Seconds of slow pictures

function frame(now) {
  const real = last ? (now - last) / 1000 : 0.016;
  const passed = Math.min(0.05, real);
  last = now;
  time += passed;
  const flows = ready && !paused;
  // The blood comes in gentle beats.
  if (flows) flowed += passed * (0.72 + 0.75 * Math.exp(-(((time % 1.25) - 0.25) ** 2) / 0.03));

  let waves = false;
  const parts = 4;
  for (let i = 0; i < parts; i++) {
    for (const bag of bags) if (bag.moving && seen(bag)) moveBag(bag, passed / parts);
    if (ready && inView(line)) ropesMove = moveRopes(passed / parts);
    waves = moveSurface(passed / parts);
  }
  const splashes = moveDrops(passed);
  const swings = (home) => bags.some((bag) => bag.home === home && bag.moving && seen(bag));
  const top = swings(rack), low = swings(line) || (ropesMove && inView(line));
  for (const bag of bags) if (bag.moving && seen(bag)) showBag(bag);
  if (stale || top || (flows && inView(plasma))) showTube();
  if (low || (flows && inView(line))) showLoops();
  if (waves) showSurface();
  if (inView(pool) && (waves || splashes || flows)) showPool();

  // Too much for this computer: first fewer pixels, then a still picture.
  slow = Math.max(0, slow + (real > 0.045 ? Math.min(real, 1) : -2 * real));
  if (slow > 1.5) {
    slow = 0;
    if (sharp > 1) {
      limit = 1;
      rest();
    } else if (flows) setPaused(true);
  }
  const alive = top || low || waves || splashes || (flows && [plasma, pool, line].some(inView));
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
  document.documentElement.toggleAttribute('data-calm', paused); // Someone wants less motion, see blood.js.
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
    // The label is measured while the bag hangs straight.
    bag.element.style.transform = 'none';
    if (bag.label) printLabel(bag, bag.label, sharp);
    bag.canvas.width = Math.round(bag.canvas.offsetWidth * sharp);
    bag.canvas.height = Math.round(bag.canvas.offsetHeight * sharp);
  }
  measureTube();
  measureLoops();
  measurePool();
  bags.forEach(showBag);
  showTube();
  showLoops();
  showSurface();
  showPool();
}

/** Its link is under the pointer now, or no longer. */
function printAgain(bag) {
  bag.element.style.transform = 'none';
  printLabel(bag, bag.label, sharp);
  showBag(bag);
}

// Called again when the browser takes the graphics away, for example after a driver problem. Then style.css draws the bags.
function changed(ok) {
  ready = true;
  button.hidden = still.matches;
  for (const bag of bags) {
    bag.canvas?.remove();
    bag.canvas = bag.paper = null;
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
for (const bag of bags) for (const name of ['pointerenter', 'pointerleave']) bag.label?.addEventListener(name, () => { if (bag.canvas && bag.label.href) printAgain(bag); });
document.fonts?.ready.then(rest);
document.addEventListener('visibilitychange', wake);
const watch = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) views.set(target, isIntersecting);
  wake();
});
for (const element of views.keys()) watch.observe(element);
for (const bag of bags) if (bag.home === rack) watch.observe(bag.element);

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
  drops = [];
  rest();
});

// The pointer pushes the bags and throws up drops of blood.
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
  if (!inView(pool)) return;
  const y = event.clientY - pool.getBoundingClientRect().top - ABOVE;
  if (Math.abs(y) > 70) return;
  const force = Math.abs(push) + Math.abs(lift);
  fast[clamp(Math.round((event.clientX / innerWidth) * POINTS), 0, POINTS)] += clamp(lift * 4 + Math.abs(push) * 2, -60, 60);
  if (force > 7 && Math.random() < 0.5) throwDrop(event.clientX + (Math.random() - 0.5) * 30, force * 7);
  wake();
}, { passive: true });

let scrolled = scrollY;
addEventListener('scroll', () => {
  const by = clamp(scrollY - scrolled, -80, 80);
  scrolled = scrollY;
  stale = true;
  if (!running) showTube();
  if (still.matches) return;
  const top = below.getBoundingClientRect().top;
  if (top > 0 && top < innerHeight) {
    for (let i = 0; i <= POINTS; i++) fast[i] += by * 0.35 * Math.sin(i * 0.32 + scrollY * 0.004);
    wake();
  }
}, { passive: true });
