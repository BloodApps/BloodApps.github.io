// Pictures for rack.js: the blood bags (WebGL2, without a library), the red blood cells and the tubes.
// The shapes come from 3D models, see ../models. How full a bag is and how its blood moves is worked out here.

const TAU = Math.PI * 2;

/** What a picture of a bag shows, in units of half a bag's width: half width, top and bottom. The bag is 2 wide and 3 high. */
export const VIEW = [1.3, 1.6, 2.1];
/** The ends of the two ports of a full bag, from the middle of the bag. */
export const PORTS = [[-0.32, 1.76], [0.32, 1.76]];

/* ---------- Red blood cells: 32 pictures of one that tumbles ---------- */

const TURNS = 32;
let large, small; // The same pictures in two sizes, because small cells look better when drawn from a small picture

function load(name) {
  const image = new Image();
  image.src = new URL(name, import.meta.url);
  return image.decode().then(() => image);
}

// Every picture gets a clear border, so that nothing of its neighbours shows when it is made smaller.
function spread(image, side) {
  const from = image.width / 8;
  const slot = Math.round(side * 1.25);
  const canvas = document.createElement('canvas');
  canvas.width = slot * 8;
  canvas.height = slot * 4;
  const one = document.createElement('canvas');
  one.width = one.height = from;
  const cut = one.getContext('2d');
  const page = canvas.getContext('2d');
  page.imageSmoothingQuality = 'high';
  for (let n = 0; n < TURNS; n++) {
    cut.clearRect(0, 0, from, from);
    cut.drawImage(image, -(n % 8) * from, -(n >> 3) * from);
    page.drawImage(one, (n % 8) * slot, (n >> 3) * slot, side, side);
  }
  return { canvas, side, slot };
}

export function drawCell(page, x, y, radius, turn, lean = 0) {
  if (!large) return;
  const n = ((Math.floor(turn * TURNS) % TURNS) + TURNS) % TURNS;
  const { canvas, side, slot } = radius < 9 ? small : large;
  const r = radius * 1.15;
  const cos = Math.cos(lean), sin = Math.sin(lean);
  page.save();
  page.transform(cos, sin, -sin, cos, x, y);
  page.drawImage(canvas, (n % 8) * slot, (n >> 3) * slot, side, side, -r, -r, 2 * r, 2 * r);
  page.restore();
}

/** The same numbers on every visit. */
export function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A square full of cells that can be repeated in every direction. The bags are filled with it.
function tile() {
  const side = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const page = canvas.getContext('2d');
  const next = dice(7);
  for (let i = 0; i < 210; i++) {
    const x = next() * side, y = next() * side, r = 27 + next() * 7, turn = next(), lean = (next() - 0.5) * 1.2;
    page.filter = `brightness(${0.62 + 0.42 * (i / 210)})`;
    for (const dx of [-side, 0, side]) for (const dy of [-side, 0, side]) {
      if (x + dx > -45 && x + dx < side + 45 && y + dy > -45 && y + dy < side + 45) drawCell(page, x + dx, y + dy, r, turn, lean);
    }
  }
  return canvas;
}

/* ---------- Bags ---------- */

const VERTEX = `#version 300 es
in vec2 aAt; out vec2 vAt; uniform vec3 uView;
void main() {
  vAt = vec2(aAt.x * uView.x, mix(uView.z, -uView.y, aAt.y * 0.5 + 0.5));
  gl_Position = vec4(aAt, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt; out vec4 color;
uniform sampler2D uMaps;  // Two rows (full, empty) with four pictures: thickness, reflection from two sides, shade
uniform sampler2D uCells;
uniform vec3 uView, uWall;
uniform vec2 uDown;       // Direction of gravity for the blood, seen from the bag
uniform vec2 uOpen;       // 1 where a tube is plugged into a port
uniform float uFill, uWave, uTime, uDrift, uTurn, uPixel, uSeed;

float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void over(inout vec4 under, vec3 c, float a) { under = vec4(c * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a)); }
vec2 at(vec2 p, float column) {
  vec2 uv = vec2((p.x + uView.x) / (2.0 * uView.x), (p.y + uView.y) / (uView.y + uView.z));
  uv = clamp(uv, 0.004, 0.996);
  return vec2((column + uv.x) / 4.0, (uv.y + (uFill > 0.0 ? 0.0 : 1.0)) / 2.0);
}
float map(vec2 p, float column) { return texture(uMaps, at(p, column)).r; }
float blurred(vec2 p, float level) { return textureLod(uMaps, at(p, 3.0), level).r; }
vec4 crowd(vec2 p, float size, float speed) {
  return texture(uCells, (p + vec2(uSeed * 0.37, uDrift * speed + uSeed * 0.61)) / size, -0.4);
}

void main() {
  vec2 p = vAt;
  vec4 o = vec4(0.0);
  float aa = uPixel;

  // Light through the blood falls on the wall behind.
  float shadow = blurred(p - vec2(0.09, 0.13), 4.2) * 1.35;
  float level = mix(1.42, -1.27, uFill);
  vec2 rim = smoothstep(vec2(0.0), vec2(0.22, 0.1), vec2(uView.x - abs(p.x), min(p.y + uView.y, uView.z - p.y)));
  over(o, uWall, clamp(shadow, 0.0, 1.0) * rim.x * rim.y * (uFill > 0.0 ? mix(0.13, 0.5, smoothstep(level - 0.15, level + 0.5, p.y)) : 0.2));

  // Ports at the lower end.
  float lower = uFill > 0.0 ? 1.38 : 1.5;
  for (int i = 0; i < 2; i++) {
    float open = i == 0 ? uOpen.x : uOpen.y;
    vec2 q = p - vec2(i == 0 ? -0.32 : 0.32, lower + 0.13);
    float port = box(q, vec2(0.088, 0.26), 0.02);
    float side = clamp(q.x / 0.088, -1.0, 1.0);
    float cover = 1.0 - smoothstep(-aa, aa, port);
    vec3 clear = mix(vec3(0.98, 0.95, 0.9), vec3(0.62, 0.5, 0.42), pow(abs(side), 3.0));
    over(o, clear, cover * 0.86);
    float inside = 1.0 - smoothstep(-aa, aa, abs(q.x) - 0.052);
    if (uFill > 0.0) over(o, mix(vec3(0.62, 0.03, 0.1), vec3(0.3, 0.0, 0.04), pow(abs(q.x) / 0.052, 2.0)), inside * cover * 0.95);
    // A ring where the tube is plugged in, or a cap to twist off.
    vec2 k = q - vec2(0.0, open > 0.5 ? 0.2 : 0.25);
    float cap = open > 0.5 ? box(k, vec2(0.115, 0.05), 0.02) : min(box(k, vec2(0.12, 0.055), 0.025), box(k - vec2(0.0, 0.05), vec2(0.06, 0.12), 0.03));
    float around = clamp(q.x / 0.12, -1.0, 1.0);
    vec3 plastic = open > 0.5 ? vec3(0.95, 0.93, 0.9) : vec3(0.24, 0.42, 0.66);
    over(o, plastic * (0.55 + 0.55 * sqrt(1.0 - around * around * 0.95)), (1.0 - smoothstep(-aa, aa, cap)) * 0.96);
    float glint = exp(-pow((side + 0.42) * 5.0, 2.0));
    over(o, vec3(1.0), glint * max(cover, 1.0 - smoothstep(-aa, aa, cap)) * 0.75);
  }

  float shade = map(p, 3.0);
  float body = smoothstep(0.04, 0.22, shade);
  if (body > 0.0) {
    float light = clamp((shade - 0.3) / 0.7, 0.0, 1.0);
    float z = map(p, 0.0);
    float shine = mix(map(p, 1.0), map(p, 2.0), clamp(0.5 + uTurn * 1.4, 0.0, 1.0));

    // The clear film. Creases are a little darker, the weld and the edge are denser.
    vec4 film = vec4(0.0);
    vec2 e = vec2(0.012, 0.0);
    vec2 slope = vec2(map(p + e.xy, 3.0) - map(p - e.xy, 3.0), map(p + e.yx, 3.0) - map(p - e.yx, 3.0));
    float crease = clamp(length(slope) * 2.4, 0.0, 1.0);
    over(film, vec3(1.0, 0.985, 0.955), 0.27);
    over(film, vec3(0.42, 0.24, 0.12), (1.0 - light) * 0.3 + crease * 0.32);
    over(film, vec3(1.0, 0.97, 0.93), 0.45 * (1.0 - smoothstep(0.12, 0.42, blurred(p, 3.0))));

    if (uFill > 0.0) {
      vec2 side = vec2(uDown.y, -uDown.x);
      float along = dot(p, side);
      float ripple = uWave * (sin(along * 5.0 + uTime * 8.0) * 0.6 + sin(along * 9.0 - uTime * 11.0) * 0.4);
      float deep = dot(p, uDown) - level - ripple;
      // The blood ends at the weld of the chamber.
      float chamber = 1.0 - smoothstep(-0.012, 0.012, box(vec2(p.x, p.y - 0.14), vec2(0.86 - 0.055 * smoothstep(-1.2, 1.0, p.y), 1.285), 0.24));
      chamber *= smoothstep(0.012, 0.05, z);
      float open = z * 0.13 + 0.01;   // The surface, seen slightly from above
      float wet = smoothstep(-aa, aa, deep + open) * chamber;
      float front = smoothstep(-aa, aa, deep - open);

      // Thin blood lets the light through, thick blood is nearly black.
      vec3 through = exp(-vec3(0.95, 7.5, 6.2) * (z * 2.3 + 0.05)) * vec3(1.02, 0.62, 0.45) + vec3(0.07, 0.0, 0.012);
      through *= 0.72 + 0.5 * light;
      vec3 blood = mix(vec3(0.55, 0.02, 0.07), through, front);

      // Full of cells at the top. Further down they fade into the plain color.
      float far = smoothstep(0.02, 1.35, deep + (z - 0.25) * 0.2);
      vec4 back = crowd(p * 1.0 + 0.31, 0.92, 0.022);
      vec4 near = crowd(p, 1.28, 0.04);
      float dim = 0.5 + 0.62 * light;
      blood = mix(blood, back.rgb / max(back.a, 0.01) * 0.5 * dim, back.a * (1.0 - smoothstep(0.0, 1.0, far * 1.15)) * 0.85);
      blood = mix(blood, near.rgb / max(near.a, 0.01) * dim, near.a * pow(1.0 - far, 1.7));
      blood *= 0.72 + 0.28 * smoothstep(0.0, 0.22, z);

      over(film, vec3(0.72, 0.05, 0.1), 0.16 * (1.0 - wet) * chamber);  // What stays on the film
      over(film, blood, wet * 0.985);
      over(film, vec3(1.0, 0.62, 0.55), 0.5 * wet * (1.0 - smoothstep(0.0, 0.016, abs(deep + open))));
      over(film, vec3(0.16, 0.0, 0.02), 0.3 * chamber * wet * (1.0 - smoothstep(0.02, 0.13, z)));
    }

    over(film, vec3(1.0, 0.985, 0.965), clamp(shine * 1.25 - 0.03, 0.0, 1.0) * (uFill > 0.0 ? 0.86 : 0.92));
    o = film * body + o * (1.0 - film.a * body);
  }
  color = o;
}`;

let gl;
let place;
const sheet = document.createElement('canvas');

function texture(unit, image, repeat) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
}

function start(maps) {
  gl = sheet.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl || gl.isContextLost()) return false;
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
  place = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    place[name] = gl.getUniformLocation(program, name);
  }
  texture(0, maps, false);
  texture(1, tile(), true);
  gl.uniform1i(place.uMaps, 0);
  gl.uniform1i(place.uCells, 1);
  gl.uniform3f(place.uView, ...VIEW);
  return true;
}

/**
 * Loads the pictures. `changed(ok)` is called when bags can be drawn, and again when the browser takes the graphics
 * away (false) or gives them back (true). The cells work without WebGL.
 */
export async function open(changed) {
  const cells = await load('img/cells.webp');
  large = spread(cells, cells.width / 8);
  small = spread(cells, 32);
  const maps = await load('img/bags.webp').catch(() => null);
  if (!maps) return changed(false);
  sheet.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    changed(false);
  });
  sheet.addEventListener('webglcontextrestored', () => changed(start(maps)));
  changed(start(maps));
}

export function drawBag(canvas, bag, time, drift) {
  const { width, height } = canvas;
  if (!width || !height) return;
  if (sheet.width !== width || sheet.height !== height) {
    sheet.width = width;
    sheet.height = height;
  }
  gl.viewport(0, 0, width, height);
  const down = bag.angle + bag.tilt;
  gl.uniform2f(place.uDown, Math.sin(down), Math.cos(down));
  gl.uniform2f(place.uOpen, ...bag.open);
  gl.uniform3f(place.uWall, ...bag.wall);
  gl.uniform1f(place.uFill, bag.fill);
  gl.uniform1f(place.uWave, bag.wave);
  gl.uniform1f(place.uTime, time);
  gl.uniform1f(place.uDrift, drift);
  gl.uniform1f(place.uTurn, bag.turn + bag.angle * 0.8);
  gl.uniform1f(place.uSeed, bag.seed);
  gl.uniform1f(place.uPixel, (VIEW[0] * 2) / width);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const page = canvas.getContext('2d');
  page.clearRect(0, 0, width, height);
  page.drawImage(sheet, 0, 0);
}

/* ---------- Tubes ---------- */

/** Points along curves, all the same distance apart. `curves` is a list of [x0, y0, x1, y1, x2, y2, x3, y3]. */
export function follow(curves, step = 4) {
  const points = [];
  let left = 0;
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of curves) {
    let px = x0, py = y0;
    const parts = 120;
    for (let i = 1; i <= parts; i++) {
      const t = i / parts, u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
      const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      const long = Math.hypot(x - px, y - py);
      const dx = (x - px) / (long || 1), dy = (y - py) / (long || 1);
      while (left <= long) {
        points.push([px + dx * left, py + dy * left, dx, dy]);
        left += step;
      }
      left -= long;
      px = x;
      py = y;
    }
  }
  return { points, step };
}

/** A clear tube with blood in it. `flow` is how far the blood has come, in pixels. Only what lies between top and bottom is drawn. */
export function drawTube(page, { points, step }, width, flow, top = -Infinity, bottom = Infinity, shadow = '#7a3a1024') {
  const seen = (p) => p[1] > top - 40 && p[1] < bottom + 40;
  const line = (aside, fall = 0) => {
    page.beginPath();
    let pen = false;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (!seen(p)) { pen = false; continue; }
      const away = fall * Math.min(1, (i * step) / 60); // The shadow starts where the tube leaves the bag.
      const x = p[0] - p[3] * aside + away * 0.8, y = p[1] + p[2] * aside + away;
      if (pen) page.lineTo(x, y);
      else page.moveTo(x, y);
      pen = true;
    }
  };
  const stroke = (color, wide) => { page.strokeStyle = color; page.lineWidth = wide * width; page.stroke(); };
  page.lineCap = 'butt';
  page.lineJoin = 'round';
  line(0, width * 0.5);
  stroke(shadow, 1.25);
  stroke(shadow, 0.75);
  line(0);
  stroke('#a5857299', 1);
  stroke('#fff6ea', 0.88);
  stroke('#c79a8c', 0.78);
  stroke('#5d0614', 0.71);
  stroke('#8a0c1f', 0.4);
  // The cells in the middle are faster than those at the wall.
  const total = points.length * step;
  const r = width * 0.215;
  for (const [aside, speed, gap, seed] of [[0.13, 0.72, 1.02, 11], [-0.13, 0.72, 1.1, 23], [0, 1, 1.24, 5]]) {
    const every = r * 2 * gap;
    const come = flow * speed;
    const first = Math.floor(-come / every);
    for (let k = first; ; k++) {
      const s = k * every + come;
      if (s >= total) break;
      if (s < r || s > total - r) continue;
      const p = points[Math.floor(s / step)];
      if (!p || !seen(p)) continue;
      const own = Math.abs(Math.sin(k * 12.9898 + seed) * 43758.5453) % 1;
      const off = (aside + (own - 0.5) * 0.06) * width;
      const on = s % step;
      drawCell(page, p[0] + p[2] * on - p[3] * off, p[1] + p[3] * on + p[2] * off, r * (0.9 + own * 0.25), own + s * 0.004 * (own > 0.5 ? 1 : -1), Math.atan2(p[3], p[2]) + own * TAU);
    }
  }
  // Light on the round wall
  line(0.31 * width);
  stroke('#ffffffd0', 0.1);
  line(0.16 * width);
  stroke('#ffffff30', 0.16);
  line(-0.36 * width);
  stroke('#ffffff80', 0.05);
}
