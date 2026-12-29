// The blood bags, the tube and the surface of the red cells.
// A bag is a pendulum, and the blood in it follows with a delay. Everything stops when it has come to rest.
// Plain WebGL2 without a library. The page is complete without this file: style.css then draws simple bags.

const NS = 'http://www.w3.org/2000/svg';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const make = (tag, attributes, parent) => {
  const element = document.createElementNS(NS, tag);
  for (const name in attributes) element.setAttribute(name, attributes[name]);
  parent?.append(element);
  return element;
};

const VIEW = [1.3, 1.6, 2.1]; // Half width, top and bottom of a picture. The bag is 2 wide and 3 high.

const rack = document.querySelector('.rack');
const bags = [...document.querySelectorAll('.bag')].map((element, i) => {
  const hook = make('svg', { class: 'hook', 'aria-hidden': 'true' }, element);
  for (const [stroke, width] of [['#5d5753', 4.4], ['#cfcac4', 2.4], ['#fff', 0.8]]) make('path', { fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round' }, hook);
  return {
    element,
    hook,
    fill: Number(element.dataset.fill),
    angle: still.matches ? 0 : [0.13, 0.1, 0.16][i % 3], speed: 0, // The bag
    tilt: 0, tiltSpeed: 0, // The surface of the blood
    turn: 0, turnSpeed: 0, // Around the hook
    wave: 0,
  };
});

/* ---------- The picture of a bag ---------- */

const VERTEX = `#version 300 es
in vec2 aAt; out vec2 vAt; uniform vec3 uView;
void main() {
  vAt = vec2(aAt.x * uView.x, mix(uView.z, -uView.y, aAt.y * 0.5 + 0.5));
  gl_Position = vec4(aAt, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt; out vec4 color;
uniform vec2 uDown;   // Direction of gravity for the blood, seen from the bag
uniform float uFill, uWave, uTime, uTurn, uSeed, uPixel;
const float A = 1.5;  // Half height

float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
// The welded chamber inside the bag. A full bag pulls its sides in.
float chamber(vec2 p) {
  float waist = 0.05 * uFill * (1.0 - p.y * p.y / (A * A));
  return box(vec2(p.x, p.y - 0.12), vec2(0.89 - waist, A - 0.24), 0.26);
}
float outer(vec2 p) {
  float waist = 0.045 * uFill * (1.0 - p.y * p.y / (A * A));
  float body = box(p, vec2(1.0 - waist, A), 0.2);
  float slit = box(p - vec2(0.0, -A + 0.17), vec2(0.16, 0.045), 0.045);
  return max(body, -slit);
}
// How thick the bag is.
float thick(vec2 p) {
  if (chamber(p) >= 0.0) return 0.0;
  // Distance to the weld, without creases in the corners.
  vec2 gap = vec2(0.89, A - 0.24) - abs(vec2(p.x, p.y - 0.12));
  float mixed = clamp(0.5 + (gap.y - gap.x) / 0.9, 0.0, 1.0);
  float d = max(min(-chamber(p), mix(gap.y, gap.x, mixed) - 0.45 * mixed * (1.0 - mixed)), 0.0);
  float t = clamp(d / 0.62, 0.0, 1.0);
  float z = sqrt(1.0 - (1.0 - t) * (1.0 - t));
  float sag = mix(0.42, 1.0, smoothstep(-A, A * 0.5, p.y));
  z *= mix(0.3, sag, smoothstep(0.0, 0.4, uFill));
  // Folds run from the weld towards the middle.
  float edge = exp(-d * 5.0);
  float ends = smoothstep(0.55, 1.2, abs(p.y - 0.12));
  float folds = mix(sin(p.y * 13.0 + noise(p * 2.5) * 7.0), sin(p.x * 15.0 + noise(p * 2.0) * 6.0), ends);
  z += folds * 0.045 * edge * smoothstep(0.0, 0.05, d);
  z += (noise(p * vec2(2.2, 1.5) + 4.0) - 0.5) * mix(0.22, 0.05, uFill) * t;
  return max(z, 0.0);
}
float pane(vec2 r, vec2 at, vec2 size, float soft) { return 1.0 - smoothstep(-soft, soft, box(r - at, size, 0.03)); }
void over(inout vec4 under, vec3 c, float a) { under = vec4(c * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a)); }

void main() {
  vec2 p = vAt;
  vec4 o = vec4(0.0);
  float aa = uPixel;
  float d = outer(p);

  // Light through the blood falls on the wall behind.
  float shadow = 1.0 - smoothstep(-0.12, 0.3, box(p - vec2(0.1, 0.2), vec2(0.92, A - 0.06), 0.3));
  over(o, mix(vec3(0.5, 0.3, 0.08), vec3(0.72, 0.13, 0.03), uFill), shadow * mix(0.16, 0.42, uFill));

  // Ports at the lower end.
  for (float s = -1.0; s < 2.0; s += 2.0) {
    vec2 q = p - vec2(s * 0.3, A + 0.1);
    float port = box(q, vec2(0.075, 0.2), 0.03);
    float round_ = clamp(q.x / 0.075, -1.0, 1.0);
    float shine = exp(-pow((round_ + 0.45) * 4.0, 2.0));
    float cover = 1.0 - smoothstep(-aa, aa, port);
    over(o, vec3(0.97, 0.95, 0.92) - 0.35 * round_ * round_, cover * 0.72);
    float inside = 1.0 - smoothstep(-aa, aa, box(q, vec2(0.036, 0.2), 0.0));
    if (s < 0.0) over(o, vec3(0.5, 0.02, 0.07), inside * step(0.01, uFill));
    else { float cap = 1.0 - smoothstep(-aa, aa, box(q - vec2(0.0, 0.17), vec2(0.115, 0.07), 0.03)); over(o, vec3(0.86, 0.9, 0.93) - 0.3 * round_ * round_, cap); }
    over(o, vec3(1.0), shine * cover * 0.8);
  }

  float body = 1.0 - smoothstep(-aa, aa, d);
  if (body > 0.0) {
    float c = chamber(p);
    float z = thick(p);
    float e = 0.012;
    vec2 slope = vec2(thick(p + vec2(e, 0)) - thick(p - vec2(e, 0)), thick(p + vec2(0, e)) - thick(p - vec2(0, e))) / (2.0 * e);
    vec3 n = normalize(vec3(-slope * 0.62, 1.0));
    vec3 r = reflect(vec3(0, 0, -1), n);
    r.x += uTurn;

    // The clear film with its welded edge.
    vec4 film = vec4(0.0);
    float weld = smoothstep(-0.02, 0.02, c);
    over(film, vec3(1.0, 0.985, 0.95), mix(0.2, 0.36, weld));
    over(film, vec3(0.45, 0.3, 0.15), 0.35 * (1.0 - smoothstep(0.0, 0.03, abs(c))));
    over(film, vec3(1.0), 0.8 * (1.0 - smoothstep(0.0, 0.022, abs(d + 0.025))));
    over(film, vec3(0.35, 0.22, 0.1), 0.16 * (1.0 - n.z) * 2.0);

    if (uFill > 0.0 && c < 0.0) {
      float level = mix(A, -A + 0.35, uFill);
      vec2 side = vec2(uDown.y, -uDown.x);
      float along = dot(p, side);
      float ripple = uWave * (sin(along * 5.0 + uTime * 8.0) * 0.6 + sin(along * 9.0 - uTime * 11.0) * 0.4);
      float deep = dot(p, uDown) - level - ripple;
      float open = z * 0.17 + 0.012; // The surface, seen slightly from above
      float wet = smoothstep(-aa, aa, deep + open);
      float front = smoothstep(-aa, aa, deep - open);
      // Thin blood lets the light through, thick blood is nearly black.
      vec3 through = exp(-vec3(0.62, 5.6, 4.6) * (z * 1.35 + 0.16)) * vec3(1.0, 0.86, 0.6) + vec3(0.13, 0.0, 0.018);
      vec3 top = mix(vec3(0.85, 0.1, 0.15), vec3(0.6, 0.02, 0.07), smoothstep(-open, open, deep));
      over(film, vec3(0.75, 0.05, 0.1), 0.14 * (1.0 - wet)); // What stays on the film
      over(film, top, wet * 0.97);
      over(film, through, front * 0.985);
      over(film, vec3(1.0, 0.55, 0.5), 0.55 * wet * (1.0 - smoothstep(0.0, 0.014, abs(deep + open))));
      film.rgb *= 1.0 - 0.25 * smoothstep(-0.07, 0.0, c);
    }

    // Two windows are reflected in the bag.
    float inner = 1.0 - weld;
    float light = pane(r.xy, vec2(-0.66, -0.12), vec2(0.13, 0.62), 0.07) * 0.85
      + pane(r.xy, vec2(0.74, 0.05), vec2(0.05, 0.5), 0.07) * 0.4
      + pane(r.xy, vec2(0.0, -0.72), vec2(0.5, 0.07), 0.08) * 0.45;
    over(film, vec3(1.0, 0.98, 0.96), clamp(light, 0.0, 1.0) * inner * mix(0.8, 0.62, uFill));
    o = film * body + o * (1.0 - film.a * body);
  }
  color = o;
}`;

let gl;
let place;
const sheet = document.createElement('canvas');

function startPicture() {
  gl = sheet.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return false;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('No 3D bags:', gl.getProgramInfoLog(program));
    return false;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  place = Object.fromEntries(['uView', 'uDown', 'uFill', 'uWave', 'uTime', 'uTurn', 'uSeed', 'uPixel'].map((name) => [name, gl.getUniformLocation(program, name)]));
  return true;
}

function size() {
  const sharp = Math.min(devicePixelRatio || 1, 2);
  for (const bag of bags) {
    bag.width = bag.element.offsetWidth;
    bag.height = bag.element.offsetHeight;
    // Over the rail, down, and through the slit of the bag.
    const end = parseFloat(getComputedStyle(bag.hook).height);
    for (const wire of bag.hook.children) wire.setAttribute('d', `M8 12C6-3 21-4 20 6C19 13 14 13 14 22V${end - 6}c0 9-10 9-10 0`);
    if (!bag.canvas) continue;
    bag.canvas.width = Math.round(bag.canvas.offsetWidth * sharp);
    bag.canvas.height = Math.round(bag.canvas.offsetHeight * sharp);
  }
}

function drawBag(bag, time) {
  bag.element.style.transform = `perspective(60rem) rotate(${bag.angle}rad) rotateY(${bag.turn}rad)`;
  if (!bag.canvas) return;
  const { width, height } = bag.canvas;
  if (sheet.width !== width || sheet.height !== height) {
    sheet.width = width;
    sheet.height = height;
  }
  gl.viewport(0, 0, width, height);
  const down = bag.angle + bag.tilt;
  gl.uniform3f(place.uView, ...VIEW);
  gl.uniform2f(place.uDown, Math.sin(down), Math.cos(down));
  gl.uniform1f(place.uFill, bag.fill);
  gl.uniform1f(place.uWave, bag.wave);
  gl.uniform1f(place.uTime, time);
  gl.uniform1f(place.uTurn, bag.turn * 0.9);
  gl.uniform1f(place.uSeed, bags.indexOf(bag) * 1.7);
  gl.uniform1f(place.uPixel, (VIEW[0] * 2) / width);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const page = bag.canvas.getContext('2d');
  page.clearRect(0, 0, width, height);
  page.drawImage(sheet, 0, 0);
}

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
  return Math.abs(bag.angle) + Math.abs(bag.speed) + Math.abs(bag.tilt) + Math.abs(bag.tiltSpeed) * 0.3 + Math.abs(bag.turn) + Math.abs(bag.turnSpeed) > 0.012;
}

/* ---------- The tube from the first bag to the red cells ---------- */

const plasma = document.querySelector('.plasma');
const cells = document.querySelector('.cells');
const tube = make('svg', { class: 'tube', 'aria-hidden': 'true' });
const strokes = ['shade', 'wall', 'in', 'shine'].map((name) => make('path', { class: name }, tube));
plasma.prepend(tube);
let lane;

function measureTube() {
  const area = plasma.getBoundingClientRect();
  const text = document.querySelector('.app-text').getBoundingClientRect();
  const picture = document.querySelector('.app img').getBoundingClientRect();
  const [first] = bags;
  const hung = rack.getBoundingClientRect();
  const wide = picture.left > text.right;
  lane = {
    height: area.height,
    // Between text and picture, or along the right edge of a narrow window.
    x: wide ? (text.right + picture.left) / 2 : area.width - 10,
    left: hung.left - rack.scrollLeft + first.element.offsetLeft + first.width / 2,
    top: hung.top - area.top + first.element.offsetTop,
    long: first.height + (first.canvas ? first.width * 0.13 : -2), // The end of the port
    wide,
  };
  tube.setAttribute('height', area.height);
}

function drawTube() {
  const { angle } = bags[0];
  const x0 = -bags[0].width * 0.15;
  const x = lane.left + x0 * Math.cos(angle) - lane.long * Math.sin(angle);
  const y = lane.top + x0 * Math.sin(angle) + lane.long * Math.cos(angle);
  const end = lane.height + 30;
  const out = [-Math.sin(angle) * 90, Math.cos(angle) * 90];
  const swing = angle * 260;
  const path = lane.wide
    ? `M${x} ${y}C${x + out[0]} ${y + out[1]} ${lane.x + swing} ${y + 60} ${lane.x + swing * 0.4} ${y + 210}S${lane.x} ${end - 240} ${lane.x} ${end - 120}V${end}`
    : `M${x} ${y}C${x + out[0] * 0.5} ${y + out[1] * 0.5 + 10} ${lane.x} ${y - 10} ${lane.x} ${y + 90}V${end}`;
  strokes.forEach((stroke, i) => {
    stroke.setAttribute('d', path);
    if (i === 3) stroke.setAttribute('transform', 'translate(-3 0)');
    if (i === 0) stroke.setAttribute('transform', 'translate(7 9)');
  });
}

/* ---------- The surface of the red cells ---------- */

const POINTS = 40;
const surface = document.querySelector('.surface');
const [coat, red] = surface.children;
const high = new Float32Array(POINTS + 1);
const fast = new Float32Array(POINTS + 1);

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

function drawSurface() {
  const line = (base, share) => {
    let d = `M0 40V${base + high[0] * share}`;
    for (let i = 0; i < POINTS; i++) {
      const step = 100 / POINTS;
      const middle = (high[i] + high[i + 1]) / 2;
      d += `Q${i * step} ${base + high[i] * share} ${(i + 0.5) * step} ${base + middle * share}`;
    }
    return `${d}L100 ${base + high[POINTS] * share}V40Z`;
  };
  coat.setAttribute('d', line(14, 1));
  red.setAttribute('d', line(25, 0.85));
}

/* ---------- Movement ---------- */

let running = 0;
let inView = true; // The bags wait while nobody sees them.
let last = 0;

function frame(now) {
  const passed = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  let busy = false;
  const steps = 4;
  let bagsMove = false;
  let surfaceMoves = false;
  for (let i = 0; i < steps; i++) {
    bagsMove = false;
    if (inView) for (const bag of bags) bagsMove = moveBag(bag, passed / steps) || bagsMove;
    surfaceMoves = moveSurface(passed / steps);
  }
  busy = bagsMove || surfaceMoves;
  if (bagsMove) for (const bag of bags) drawBag(bag, now / 1000);
  if (bagsMove) drawTube();
  if (surfaceMoves) drawSurface();
  running = busy && !document.hidden ? requestAnimationFrame(frame) : 0;
}

function wake() {
  if (running || still.matches) return;
  last = 0;
  running = requestAnimationFrame(frame);
}

function rest() {
  size();
  measureTube();
  for (const bag of bags) drawBag(bag, 0);
  drawTube();
  drawSurface();
}

function showPicture() {
  if (!startPicture()) return;
  for (const bag of bags) {
    bag.canvas = document.createElement('canvas');
    bag.element.prepend(bag.canvas);
    bag.element.classList.add('drawn');
  }
}

// The browser can take the graphics away, for example after a driver problem. Then style.css draws the bags.
sheet.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  for (const bag of bags) {
    bag.canvas?.remove();
    bag.canvas = null;
    bag.element.classList.remove('drawn');
  }
  rest();
});
sheet.addEventListener('webglcontextrestored', () => {
  showPicture();
  rest();
});

showPicture();

rest();
wake();
new ResizeObserver(rest).observe(plasma);
document.fonts?.ready.then(rest);
document.addEventListener('visibilitychange', wake);
new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting;
  if (inView) wake();
}).observe(rack);
rack.addEventListener('scroll', () => {
  measureTube();
  drawTube();
  tube.style.opacity = rack.scrollLeft > bags[0].width / 3 ? 0 : 1;
}, { passive: true });
rack.addEventListener('focusin', (event) => event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
still.addEventListener('change', () => {
  if (!still.matches) return;
  cancelAnimationFrame(running);
  running = 0;
  for (const bag of bags) bag.angle = bag.speed = bag.tilt = bag.tiltSpeed = bag.turn = bag.turnSpeed = bag.wave = 0;
  high.fill(0);
  fast.fill(0);
  rest();
});

// The pointer pushes the bags and draws waves in the red cells.
addEventListener('pointermove', (event) => {
  if (still.matches) return;
  const push = clamp(event.movementX || 0, -30, 30);
  for (const bag of bags) {
    const box = bag.element.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) continue;
    const lever = (event.clientY - box.top) / box.height;
    bag.speed -= push * 0.0042 * lever;
    bag.turnSpeed += push * 0.006 * (event.clientX < (box.left + box.right) / 2 ? -1 : 1);
    wake();
  }
  const top = cells.getBoundingClientRect().top;
  if (Math.abs(event.clientY - top) < 70) {
    const i = Math.round((event.clientX / innerWidth) * POINTS);
    fast[clamp(i, 0, POINTS)] += clamp((event.movementY || 0) * 4 + Math.abs(push) * 2, -60, 60);
    wake();
  }
}, { passive: true });

let scrolled = scrollY;
addEventListener('scroll', () => {
  const by = clamp(scrollY - scrolled, -80, 80);
  scrolled = scrollY;
  if (still.matches) return;
  const top = cells.getBoundingClientRect().top;
  if (top > 0 && top < innerHeight) {
    for (let i = 0; i <= POINTS; i++) fast[i] += by * 0.35 * Math.sin(i * 0.32 + scrollY * 0.004);
    wake();
  }
}, { passive: true });
