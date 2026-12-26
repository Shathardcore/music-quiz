// Снег на стекле после броска снеговика: комки, крупинки вокруг, сползание рывками и мокрый след.
// Часть новогоднего оформления, зовётся из js/newyear-toss.js.
// Каждая крупинка добавляет толщину в общую карту, свет и тень считаются по этой карте на видеокарте.

const LIFE = 8; // секунд от удара до чистого стекла
const THAW = 4; // когда начинает таять всё сразу
const SIDE = 2.7; // холст: столько радиусов пятна влево, вправо и вверх
const DOWN = 6.2; // и столько вниз
const MOST = 1600; // крупинок сразу
const FIELDS = 6; // чисел на вершину

const random = (from, to) => from + Math.random() * (to - from);
const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;

const GRAIN_VERTEX = `#version 300 es
in vec4 spot; in vec2 kind; out vec2 at; out float high;
void main() { gl_Position = vec4(spot.xy, 0., 1.); at = spot.zw; high = kind.x; }`;
const GRAIN = `#version 300 es
precision highp float; in vec2 at; in float high; uniform sampler2D lumps; out vec4 color;
void main() { color = vec4(texture(lumps, at).r * high, 0., 0., 1.); }`;
const LIGHT_VERTEX = `#version 300 es
in vec4 spot; out vec2 at;
void main() { gl_Position = vec4(spot.xy, 0., 1.); at = spot.xy * .5 + .5; }`;
const LIGHT = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D map; uniform vec2 pixel; uniform float melt; uniform float size; out vec4 color;
float raw(vec2 p) { return max(0., texture(map, p).r - melt); }
float thick(vec2 p) { return 1. - exp(-raw(p) * 1.5); } // о стекло снег сплющен: толстое место плоское
void main() {
  float h = thick(at);
  vec2 near = pixel * max(1., size * .010), far = pixel * size * .035;
  vec2 fine = vec2(thick(at + vec2(near.x, 0.)) - thick(at - vec2(near.x, 0.)), thick(at + vec2(0., near.y)) - thick(at - vec2(0., near.y)));
  vec2 wide = vec2(thick(at + vec2(far.x, 0.)) - thick(at - vec2(far.x, 0.)), thick(at + vec2(0., far.y)) - thick(at - vec2(0., far.y)));
  vec3 normal = normalize(vec3(-(fine * 1.05 + wide * 1.1), .66));
  vec3 sun = normalize(vec3(-.5, .68, .62));
  float light = dot(normal, sun);
  float snow = smoothstep(.17, .30, h);
  float water = smoothstep(.025, .09, h) * (1. - snow);
  float shade = clamp(light * .5 + .5, 0., 1.);
  vec3 body = mix(vec3(.47, .60, .69), vec3(.99, 1., 1.), smoothstep(.52, .93, shade));
  body = mix(body, vec3(.80, .87, .91), smoothstep(.72, 1., h) * .28); // самая толща темнее, сквозь неё не проходит свет
  float glint = pow(max(0., dot(reflect(-sun, normal), vec3(0., 0., 1.))), 26.);
  vec3 wet = mix(vec3(.62, .74, .80), vec3(1.), glint);
  float wetness = water * (.20 + .75 * glint + .25 * (1. - shade));
  float shadow = thick(at + vec2(-.030, .045) * size * pixel) * .34 * (1. - snow); // тень снега на том, что за стеклом
  float a = max(snow * .985, wetness);
  vec3 c = mix(wet, body, snow);
  color = vec4(c * a, a + shadow * (1. - a));
}`;

/** Четыре комковатых пятна 2 на 2: из них складывается весь снег. */
function lumpy() {
  const size = 256;
  const half = size / 2;
  const data = new Uint8Array(size * size);
  const layers = [[5, 0.4], [11, 0.32], [27, 0.28]].map(([cells, part]) => ({ cells, part, grid: Float32Array.from({ length: (cells * 2 + 2) ** 2 }, Math.random) }));
  const soft = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (const { cells, part, grid } of layers) {
        const wide = cells * 2 + 2;
        const u = (x / half) * cells;
        const v = (y / half) * cells;
        const i = Math.floor(v) * wide + Math.floor(u);
        const a = soft(u % 1);
        const b = soft(v % 1);
        sum += part * ((grid[i] * (1 - a) + grid[i + 1] * a) * (1 - b) + (grid[i + wide] * (1 - a) + grid[i + wide + 1] * a) * b);
      }
      const far = Math.hypot((x % half) / half - 0.5, (y % half) / half - 0.5) * 2;
      data[y * size + x] = 255 * clamp(ease((1 - far) * 1.7) * (0.15 + sum * 1.5) - ease(far) * 0.25);
    }
  }
  return { size, data };
}

/** Рисовальщик на видеокарте. Без WebGL 2 или без видеокарты вернёт null: снеговик не бросает, чтобы игра не тормозила. */
export function glass() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const fine = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const program = (vertex, fragment) => {
    const made = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.bindAttribLocation(made, 0, 'spot');
    gl.bindAttribLocation(made, 1, 'kind');
    gl.linkProgram(made);
    return gl.getProgramParameter(made, gl.LINK_STATUS) ? made : null;
  };
  const grains = program(GRAIN_VERTEX, GRAIN);
  const light = program(LIGHT_VERTEX, LIGHT);
  if (!grains || !light) return null;
  const picture = (filter) => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return made;
  };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const { size, data } = lumpy();
  const lumps = picture(gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  const map = picture(gl.LINEAR);
  const target = gl.createFramebuffer();
  const points = new Float32Array(MOST * 6 * FIELDS);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, points.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, FIELDS * 4, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, FIELDS * 4, 16);
  const uniform = Object.fromEntries(['map', 'pixel', 'melt', 'size'].map((name) => [name, gl.getUniformLocation(light, name)]));

  return {
    canvas,
    resize(r, sharp) {
      const wide = Math.round(r * SIDE * 2 * sharp);
      const high = Math.round(r * (SIDE + DOWN) * sharp);
      if (canvas.width === wide && canvas.height === high) return;
      canvas.width = wide;
      canvas.height = high;
      gl.bindTexture(gl.TEXTURE_2D, map);
      if (fine) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, wide, high, 0, gl.RED, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
    },
    /** list: крупинки в радиусах пятна от места удара. */
    paint(list, melt, r, sharp) {
      let n = 0;
      for (const g of list.slice(0, MOST)) {
        if (g.high < 0.004) continue;
        const c = Math.cos(g.turn) * g.size;
        const s = Math.sin(g.turn) * g.size;
        const u = (g.look % 2) / 2;
        const v = (g.look >> 1) / 2;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          points[n++] = (g.x + a * c - b * s) / SIDE;
          points[n++] = 1 - ((g.y + (a * s + b * c) * g.long + SIDE) / (SIDE + DOWN)) * 2;
          points[n++] = u + (a + 1) * 0.247 + 0.003;
          points[n++] = v + (b + 1) * 0.247 + 0.003;
          points[n++] = g.high;
          points[n++] = 0;
        }
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, points.subarray(0, n));
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(grains);
      gl.bindTexture(gl.TEXTURE_2D, lumps);
      gl.drawArrays(gl.TRIANGLES, 0, n / FIELDS);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.BLEND);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(light);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.uniform2f(uniform.pixel, 1 / canvas.width, 1 / canvas.height);
      gl.uniform1f(uniform.melt, melt);
      gl.uniform1f(uniform.size, r * sharp);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array([-1, -1, 0, 0, 0, 0, 3, -1, 0, 0, 0, 0, -1, 3, 0, 0, 0, 0]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

const speck = (x, y, size, high, more) => ({ homeX: x, homeY: y, x, y, size, full: high, high, long: 1, turn: random(0, 7), look: Math.floor(Math.random() * 4), fade: Infinity, ...more });

/** Одно пятно от удара до чистого стекла. Все размеры в радиусах пятна. */
export function splatter() {
  const list = [];
  const lumps = []; // комки, каждый сползает сам по себе

  // Плотные комки: сплющенная середина и лепестки вокруг, между ними просветы
  const count = 11;
  for (let i = 0; i < count; i++) {
    const a = i ? (i / (count - 1)) * Math.PI * 2 + random(-0.25, 0.25) : 0;
    const far = i ? random(0.4, 0.78) : 0;
    const size = i ? random(0.2, 0.36) : 0.42;
    const lump = { x: Math.cos(a) * far, y: Math.sin(a) * far * 0.92, size, down: 0, side: 0, speed: 0, aim: 0, wait: random(0.5, 1.9) - Math.sin(a) * 0.35, turnAt: 0, pace: random(0.35, 0.95) * (0.7 + size), left: 0 };
    lumps.push(lump);
    const grains = Math.round(26 + size * 70);
    for (let k = 0; k < grains; k++) {
      const angle = random(0, Math.PI * 2);
      const out = Math.sqrt(Math.random()) * size;
      const y = Math.sin(angle) * out;
      // Верхние крупинки отстают первыми и остаются на стекле следом
      list.push(speck(lump.x + Math.cos(angle) * out, lump.y + y, size * random(0.22, 0.5), random(0.3, 0.62), { lump, stay: (0.15 + 3.4 * Math.random() ** 1.3) * (0.35 + 1.3 * clamp(0.5 + y / size / 2)) }));
    }
  }
  // Брызги лучами и снежная пыль, чем дальше, тем мельче и реже
  const rays = Array.from({ length: 17 }, () => ({ a: random(0, Math.PI * 2), far: random(1.15, 2.2) }));
  for (let i = 0; i < 420; i++) {
    const ray = rays[i % rays.length];
    const lined = i < 230;
    const part = Math.random() ** 1.25;
    const a = lined ? ray.a + bell() * 0.11 : random(0, Math.PI * 2);
    const far = lined ? 0.7 + part * (ray.far - 0.7) : 0.75 + 1.45 * part * Math.random();
    const size = random(0.018, 0.06) * (1.5 - part * 0.8) * (Math.random() < 0.09 ? 2 : 1);
    list.push(speck(Math.cos(a) * far, Math.sin(a) * far, size, random(0.5, 1.1), { slip: Math.random() < 0.3 ? random(0.02, 0.22) : 0, wait: random(0.4, 3), fade: random(1.6, 5) }));
  }
  // Капли талой воды сбегают быстрее снега
  for (let i = 0; i < 7; i++) {
    lumps.push({ x: random(-0.75, 0.75), y: random(0.45, 0.8), size: random(0.03, 0.055), down: 0, side: 0, speed: 0, aim: 0, wait: random(1.1, 3.4), turnAt: 0, pace: random(0.9, 1.7), left: 0, water: true });
    const lump = lumps.at(-1);
    list.push(speck(lump.x, lump.y, lump.size * 1.6, 0.34, { lump, stay: Infinity, long: 1.5, turn: 0 }));
  }

  return {
    age: 0,
    over() { return this.age > LIFE; },
    step(passed) {
      this.age += passed;
      const { age } = this;
      for (const lump of lumps) {
        if (age < lump.wait) continue;
        // То прилипнет, то сорвётся
        if (age > lump.turnAt) {
          const stuck = lump.aim > lump.pace * 0.3;
          lump.aim = lump.pace * (stuck ? random(0.03, 0.2) : random(0.8, 2.1));
          lump.turnAt = age + (stuck ? random(0.15, 0.6) : random(0.25, 0.9));
          lump.drift = bell() * (lump.water ? 0.28 : 0.07);
        }
        lump.speed += (lump.aim - lump.speed) * Math.min(1, passed * (lump.aim > lump.speed ? 5 : 11));
        lump.down += lump.speed * passed;
        lump.side += lump.drift * lump.speed * passed;
        lump.left += lump.speed * passed;
        // Мокрый след
        const every = lump.water ? 0.022 : 0.035;
        while (lump.left > every && list.length < MOST) {
          lump.left -= every;
          const x = lump.x + lump.side + bell() * lump.size * (lump.water ? 0.15 : 0.75);
          const y = lump.y + lump.down - lump.size * (lump.water ? 0.4 : random(0, 0.7));
          list.push(speck(x, y, lump.water ? lump.size * random(0.7, 1) : random(0.03, 0.085), lump.water ? 0.15 : random(0.1, 0.42), { long: random(1, 1.7), turn: 0, fade: age + random(0.1, 0.7), born: age }));
        }
      }
      const burst = 1 - (1 - clamp(age / 0.16)) ** 3; // удар: снег разлетается по стеклу и сразу тормозит
      for (const g of list) {
        const pop = g.born ? 1 : 0.32 + 0.68 * burst;
        let down = 0;
        let side = 0;
        if (g.lump) {
          if (g.lump.down > g.stay) {
            g.rest = { down: g.lump.down, side: g.lump.side };
            g.lump = undefined;
            g.fade = age + random(0.1, 0.9);
          } else ({ down, side } = g.lump);
        }
        if (g.rest) {
          g.rest.down += passed * 0.03;
          ({ down, side } = g.rest);
        } else if (g.slip && age > g.wait) down = (age - g.wait) * g.slip;
        g.x = g.homeX * pop + side;
        g.y = g.homeY * pop + down;
        g.high = g.full * (g.born ? 1 : 0.5 + 0.5 * burst) * Math.exp(-Math.max(0, age - g.fade) / 0.9);
      }
    },
    draw(glass, r, sharp) {
      glass.paint(list, 2.4 * clamp((this.age - THAW) / (LIFE - THAW)) ** 1.8, r, sharp);
    },
  };
}

export { SIDE, DOWN };
