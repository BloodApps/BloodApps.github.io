// Pictures for rack.js: the blood bags (WebGL2, without a library) and the tubes.
// The shapes come from 3D models, see ../models. How full a bag is and how its blood moves is worked out here.

/** What a picture of a bag shows, in units of half a bag's width: half width, top and bottom. The bag is 2 wide and 3 high. */
export const VIEW = [1.3, 1.6, 2.1];
/** The ends of the two ports of a full bag, from the middle of the bag. */
export const PORTS = [[-0.32, 1.755], [0.32, 1.755]];

function load(name) {
  const image = new Image();
  image.src = new URL(name, import.meta.url);
  return image.decode().then(() => image);
}

/* ---------- Bags ---------- */

// Where a place of the foil was when it still lay flat, see moved in ../models/bag.py. What is printed on a label
// bends with it. The bag is seen slightly from above, so a round belly pulls the middle down.
const FLAT = `uniform sampler2D uMoved, uMaps;
uniform highp float uFill;
vec2 flatten(vec2 p) {
  vec2 uv = clamp(vec2((p.x + uView.x) / (2.0 * uView.x), (p.y + uView.y) / (uView.y + uView.z)), 0.01, 0.99);
  float row = uFill > 0.0 ? 0.0 : 1.0;
  vec2 way = textureLod(uMoved, vec2(uv.x, (uv.y + row) / 2.0), 0.0).rg - 0.5;
  float belly = uFill > 0.0 ? textureLod(uMaps, vec2(uv.x / 4.0, uv.y / 2.0), 3.0).r : 0.0;
  return p + vec2(way.x, -way.y) * 0.5 - vec2(0.0, belly * 0.2);
}`;

const VERTEX = `#version 300 es
in vec2 aAt; out vec2 vAt; flat out vec4 vLabel;
uniform vec3 uView;
uniform vec4 uLabel; // Middle and half size of the label
FLAT
void main() {
  vAt = vec2(aAt.x * uView.x, mix(uView.z, -uView.y, aAt.y * 0.5 + 0.5));
  // The label goes through the middles of its four sides, so it stays where its link is. In between it bends.
  vec2 m = uLabel.xy, x = vec2(uLabel.z, 0.0), y = vec2(0.0, uLabel.w);
  float l = flatten(m - x).x, r = flatten(m + x).x, t = flatten(m - y).y, b = flatten(m + y).y;
  vLabel = vec4(l + r, t + b, max(r - l, 0.01), max(b - t, 0.01)) * 0.5;
  gl_Position = vec4(aAt, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt; flat in vec4 vLabel; out vec4 color;
// uMaps: Two rows (full, empty) with four pictures: thickness, reflection from two sides, shade
uniform sampler2D uPorts; // Three pictures: with a tube, with a cap, and a cap on an empty bag
uniform sampler2D uPaper;
uniform vec3 uView, uWall;
uniform vec4 uLabel;
uniform vec2 uDown;       // Direction of gravity for the blood, seen from the bag
uniform vec2 uOpen;       // 1 where a tube is plugged into a port
uniform float uWave, uTime, uTurn, uPixel;
FLAT

float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void over(inout vec4 under, vec3 c, float a) { under = vec4(c * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a)); }
vec2 at(vec2 p, float column) {
  vec2 uv = vec2((p.x + uView.x) / (2.0 * uView.x), (p.y + uView.y) / (uView.y + uView.z));
  uv = clamp(uv, 0.004, 0.996);
  return vec2((column + uv.x) / 4.0, (uv.y + (uFill > 0.0 ? 0.0 : 1.0)) / 2.0);
}
float map(vec2 p, float column) { return texture(uMaps, at(p, column)).r; }
float blurredZ(vec2 p) { return textureLod(uMaps, at(p, 0.0), 3.0).r; }
float blurred(vec2 p, float level) { return textureLod(uMaps, at(p, 3.0), level).r; }

vec4 port(vec2 q, float kind, float level) {
  vec2 uv = vec2((q.x + 0.24) / 0.48, (q.y + 0.3) / 0.92);
  if (uv != clamp(uv, 0.0, 1.0)) return vec4(0.0);
  return textureLod(uPorts, vec2((kind + uv.x) / 3.0, uv.y), level);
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

  // Ports at the lower end, with a tube or a cap
  float lower = uFill > 0.0 ? 1.35 : 1.52;
  for (int i = 0; i < 2 && p.y > lower - 0.3; i++) {
    float kind = (i == 0 ? uOpen.x : uOpen.y) > 0.5 ? 0.0 : uFill > 0.0 ? 1.0 : 2.0;
    vec2 q = p - vec2(i == 0 ? -0.32 : 0.32, lower);
    over(o, uWall, port(q - vec2(0.05, 0.07), kind, 3.5).a * 0.3);
    vec4 c = port(q, kind, 0.0);
    o = c + o * (1.0 - c.a);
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
      float sunk = smoothstep(0.0, 1.9, deep);
      vec3 through = exp(-vec3(1.25, 6.0, 4.6) * (z * 1.9 + 0.12 + 0.35 * sunk)) * vec3(0.92, 0.5, 0.42) + vec3(0.085, 0.0, 0.01);
      through *= 0.62 + 0.55 * light;
      vec3 blood = mix(vec3(0.5, 0.018, 0.05), through, front);

      blood *= 0.72 + 0.28 * smoothstep(0.0, 0.22, z);
      // A window that is mirrored in the round, wet front
      vec2 far = vec2(0.09, 0.0);
      vec2 round_ = vec2(blurredZ(p + far.xy) - blurredZ(p - far.xy), blurredZ(p + far.yx) - blurredZ(p - far.yx)) / 0.18;
      vec2 mirror = abs(round_ - vec2(0.42, 0.1)) - vec2(0.13, 0.3);
      float pane = 1.0 - smoothstep(-0.05, 0.07, max(mirror.x, mirror.y));
      blood += vec3(1.0, 0.72, 0.68) * pane * 0.2 * front;

      over(film, vec3(0.72, 0.05, 0.1), 0.16 * (1.0 - wet) * chamber);  // What stays on the film
      over(film, blood, wet * 0.985);
      over(film, vec3(1.0, 0.62, 0.55), 0.5 * wet * (1.0 - smoothstep(0.0, 0.016, abs(deep + open))));
      over(film, vec3(0.16, 0.0, 0.02), 0.3 * chamber * wet * (1.0 - smoothstep(0.02, 0.13, z)));
    }

    over(film, vec3(1.0, 0.985, 0.965), clamp(shine * 1.25 - 0.03, 0.0, 1.0) * (uFill > 0.0 ? 0.86 : 0.92));

    vec2 beside = abs(p - uLabel.xy) - uLabel.zw;
    if (uLabel.z > 0.0 && max(beside.x, beside.y) < 0.12) {
      // Paper on the foil. Small creases press through, and it shines less than the plastic.
      vec2 near = vec2(0.03, 0.0), far = vec2(0.09, 0.0);
      vec2 fine = vec2(blurred(p + near.xy, 2.5) - blurred(p - near.xy, 2.5), blurred(p + near.yx, 2.5) - blurred(p - near.yx, 2.5));
      vec2 round_ = vec2(blurredZ(p + far.xy) - blurredZ(p - far.xy), blurredZ(p + far.yx) - blurredZ(p - far.yx)) / 0.18;
      vec2 on = (flatten(p) - vLabel.xy + fine * 0.035) / vLabel.zw * 0.5 + 0.5;
      float under = textureLod(uPaper, on - vec2(0.008, 0.02), 4.0).a;
      over(film, vec3(0.1, 0.0, 0.01), under * 0.42);
      vec4 paper = texture(uPaper, on, -0.5);
      float lit = 0.97 - 0.5 * clamp(-round_.x, 0.0, 1.0) - 0.16 * clamp(round_.x - 0.3, 0.0, 1.0) - 0.3 * clamp(-round_.y, 0.0, 1.0);
      lit += clamp((blurred(p, 1.5) - blurred(p, 4.0)) * 1.3, -0.35, 0.1);
      paper.rgb *= mix(vec3(0.5, 0.38, 0.34), vec3(1.0), clamp(lit, 0.0, 1.0));
      paper.rgb += vec3(1.0, 0.97, 0.93) * shine * 0.16 * paper.a;
      film = paper + film * (1.0 - paper.a);
    }
    o = film * body + o * (1.0 - film.a * body);
  }
  color = o;
}`;

let gl;
let place;
const sheet = document.createElement('canvas');

function texture(unit, image, name = gl.createTexture()) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, name);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
  return name;
}

function start(pictures) {
  gl = sheet.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl || gl.isContextLost()) return false;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source.replace('FLAT', () => FLAT));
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
  ['uMaps', 'uPorts', 'uMoved', 'uPaper'].forEach((name, unit) => {
    gl.uniform1i(place[name], unit);
    if (pictures[unit]) texture(unit, pictures[unit]);
  });
  gl.uniform3f(place.uView, ...VIEW);
  return true;
}

/**
 * Loads the pictures. `changed(ok)` is called when bags can be drawn, and again when the browser takes the graphics
 * away (false) or gives them back (true). The tubes work without WebGL.
 */
export async function open(changed) {
  const pictures = await Promise.all(['img/bags.webp', 'img/ports.webp', 'img/moved.webp'].map(load)).catch(() => null);
  if (!pictures) return changed(false);
  sheet.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    changed(false);
  });
  sheet.addEventListener('webglcontextrestored', () => changed(start(pictures)));
  changed(start(pictures));
}

export function drawBag(canvas, bag, time) {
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
  gl.uniform1f(place.uTurn, bag.turn + bag.angle * 0.8);
  gl.uniform1f(place.uPixel, (VIEW[0] * 2) / width);
  gl.uniform4f(place.uLabel, ...(bag.paper?.place ?? [0, 0, 0, 0]));
  if (bag.paper) {
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, bag.paper.texture);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const page = canvas.getContext('2d');
  page.clearRect(0, 0, width, height);
  page.drawImage(sheet, 0, 0);
}

/* ---------- Labels ---------- */

const sticker = document.createElement('canvas');
const WIDTHS = [['condensed', 75], ['semi-condensed', 87.5], ['normal', 100], ['semi-expanded', 112.5], ['expanded', 125]];

/**
 * Prints the label of a bag, a normal element of the page, onto its foil. The element keeps its place, its link and its
 * text for screen readers, but style.css makes it clear. The bag must hang straight when this is called.
 */
export function printLabel(bag, label, sharp) {
  const box = label.getBoundingClientRect();
  const hung = label.parentElement.getBoundingClientRect();
  const rim = 12; // Clear pixels around the paper
  const scale = Math.min(4, sharp * 2);
  sticker.width = Math.ceil((box.width + 2 * rim) * scale);
  sticker.height = Math.ceil((box.height + 2 * rim) * scale);
  const page = sticker.getContext('2d');
  const reset = () => page.setTransform(scale, 0, 0, scale, (rim - box.left) * scale, (rim - box.top) * scale);
  reset();
  page.fillStyle = '#fffdf8';
  page.beginPath();
  page.roundRect(box.left, box.top, box.width, box.height, 4);
  page.fill();
  page.fillStyle = page.strokeStyle = '#2a060d';
  for (const part of label.querySelectorAll('*')) {
    const line = parseFloat(getComputedStyle(part).borderTopWidth);
    const at = part.getBoundingClientRect();
    if (line) page.fillRect(at.left, at.top, at.width, line);
    if (part.localName !== 'svg') continue;
    const view = part.viewBox.baseVal;
    page.translate(at.left, at.top);
    page.scale(at.width / view.width, at.height / view.height);
    for (const path of part.querySelectorAll('path')) page.fill(new Path2D(path.getAttribute('d')));
    reset();
  }
  const texts = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    const text = texts.currentNode;
    const style = getComputedStyle(text.parentElement);
    const lines = [];
    for (const word of text.data.matchAll(/\S+/g)) {
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const at = range.getBoundingClientRect();
      const line = lines.at(-1);
      if (line && Math.abs(line.top - at.top) < 3) Object.assign(line, { text: `${line.text} ${word[0]}`, right: at.right });
      else lines.push({ text: word[0], left: at.left, right: at.right, top: at.top });
    }
    // A canvas knows only some widths of letters. The rest is a slight stretch.
    const width = parseFloat(style.fontStretch) || 100;
    const near = WIDTHS.reduce((a, b) => (Math.abs(b[1] - width) < Math.abs(a[1] - width) ? b : a));
    page.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    page.fontStretch = near[0];
    const underlined = text.parentElement.localName === 'strong' && label.matches(':hover');
    for (const { text: words, left, right, top } of lines) {
      const size = page.measureText(words);
      page.translate(left, top + size.fontBoundingBoxAscent);
      page.scale((right - left) / size.width, 1);
      page.fillText(words, 0, 0);
      if (underlined) page.fillRect(0, parseFloat(style.fontSize) * 0.12, size.width, parseFloat(style.fontSize) * 0.09);
      reset();
    }
  }
  const unit = bag.width / 2;
  bag.paper = {
    texture: texture(3, sticker, bag.paper?.texture),
    place: [
      (box.left + box.width / 2 - hung.left) / unit - 1, (box.top + box.height / 2 - hung.top - bag.drop) / unit - 1.5,
      (box.width / 2 + rim) / unit, (box.height / 2 + rim) / unit,
    ],
  };
}

/* ---------- Tubes ---------- */

/** Curves for follow() that go smoothly through points. */
export function through(points) {
  const at = (i) => points[Math.min(points.length - 1, Math.max(0, i))];
  return points.slice(1).map((end, k) => {
    const [a, b, c, d] = [at(k - 1), at(k), end, at(k + 2)];
    return [b[0], b[1], b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]];
  });
}

/** Points along curves, all the same distance apart. `curves` is a list of [x0, y0, x1, y1, x2, y2, x3, y3]. */
export function follow(curves, step = 4, parts = 120) {
  const points = [];
  let left = 0;
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of curves) {
    let px = x0, py = y0;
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
  const lost = Math.max(0, points.findIndex(seen)) * step; // The dashes start with the part in view.
  const line = (aside, fall = 0, cut = 0) => {
    page.beginPath();
    let pen = false;
    for (let i = cut; i < points.length - cut; i++) {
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
  stroke('#4d0410', 0.71);
  stroke('#75081a', 0.42);
  // The blood is not even: brighter and darker stretches pass, and now and then a small bubble.
  page.lineCap = 'round';
  const cut = Math.ceil((width * 0.23) / step); // The round ends stay inside the tube.
  line(0, 0, cut);
  for (const [color, wide, dashes, speed] of [['#a50e222e', 0.46, [70, 46, 24, 88], 1], ['#c81a3028', 0.24, [38, 74, 16, 52], 1.12], ['#2c02083c', 0.42, [30, 102, 52, 63], 0.94]]) {
    const all = dashes.reduce((a, b) => a + b);
    // Three layers of different length make soft ends.
    for (let i = 0; i < 3; i++) {
      page.setLineDash(dashes.map((long, k) => Math.max(0.1, long + (k % 2 ? 1 : -1) * i * 9)));
      page.lineDashOffset = (Math.max(lost, cut * step) - flow * speed) % all - i * 4.5;
      stroke(color, wide);
    }
  }
  page.setLineDash([]);
  page.lineCap = 'butt';
  const total = points.length * step;
  const every = 163;
  for (let k = Math.floor(-flow / every); ; k++) {
    const own = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
    const s = (k + own * 0.7) * every + flow;
    if (k * every + flow > total) break;
    const p = points[Math.floor(s / step)];
    if (!p || s < width || s > total - width || !seen(p)) continue;
    const off = (own - 0.35) * 0.3 * width, r = width * (0.05 + ((own * 7) % 1) * 0.075);
    const x = p[0] - p[3] * off, y = p[1] + p[2] * off;
    page.beginPath();
    page.arc(x, y, r, 0, 7);
    page.fillStyle = '#e8788480';
    page.fill();
    page.strokeStyle = '#3a030c';
    page.lineWidth = r * 0.45;
    page.stroke();
    page.beginPath();
    page.arc(x - r * 0.3, y - r * 0.35, r * 0.34, 0, 7);
    page.fillStyle = '#fff';
    page.fill();
  }
  line(0);
  // Light on the round wall
  line(0.31 * width);
  stroke('#ffffffd0', 0.1);
  line(0.16 * width);
  stroke('#ffffff30', 0.16);
  line(-0.36 * width);
  stroke('#ffffff80', 0.05);
}
