// Живой снег на панелях: копится, сдвигается мышкой или пальцем, катается в комья, бросается, складывается в снеговика.
// Часть новогоднего оформления, запускается из js/newyear.js. Рисует на своём холсте поверх игры, нажатия холст не ловит.

import { tossing } from './newyear-toss.js';

const GRAVITY = 1500; // точек в секунду за секунду, как и все размеры ниже, при --snow: 1
const STEP = 2.5; // ширина столбика снега
const LAYER = 5; // ровный слой, на нём растут сугробы
const PILE = 48; // выше снег не держится
const LEAST = 7; // радиус самого маленького кома, наибольшего нет: ком растёт, пока есть снег
const HARD = 720; // скорость удара, от которой ком рассыпается
const REST = 5000; // сколько миллисекунд расчищенное место остаётся чистым
const MELT = 45000; // через сколько брошенный ком начинает таять, снеговик не тает
const TALL = 5; // снеговик из стольких комьев бросает снежок в экран
const WINDUP = 0.6; // секунд на замах
const BELOW = 18; // насколько ниже кромки мышка ещё толкает снег
const BUSY = 'a, button, input, select, textarea, label, summary, dialog, [role=option], .cuts'; // здесь нажатие достаётся игре

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

/** Случайный ряд, одинаковый для одного ключа: сугробы лежат на своих местах и после перерисовки. */
function dice(key) {
  let seed = 7;
  for (const letter of key) seed = (seed * 31 + letter.charCodeAt()) >>> 0;
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** До какой высоты снег дорастает в каждом месте. */
function drifts(key, count) {
  const roll = dice(key);
  const width = count * STEP;
  const many = Math.max(2, Math.round(width / 170));
  const humps = Array.from({ length: many }, (_, i) => ({ at: ((i + 0.15 + roll() * 0.7) / many) * width, wide: 34 + roll() * 46, high: 6 + roll() * 11 }));
  const phase = roll() * 9;
  return Float32Array.from({ length: count }, (_, i) => {
    const x = i * STEP;
    let high = LAYER + 1.4 * Math.sin(x / 23 + phase) + 0.7 * Math.sin(x / 9 + phase * 2);
    for (const h of humps) high += h.high * Math.exp(-(((x - h.at) / h.wide) ** 2));
    return high;
  });
}

/** Неровности снега на коме: мягкие тени без чётких краёв. Рисуются один раз и вращаются вместе с комом. */
function texture() {
  const size = 320;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const pen = canvas.getContext('2d');
  const image = pen.createImageData(size, size);
  const layers = [[4, 0.45], [9, 0.3], [24, 0.2], [80, 0.2]].map(([cells, part]) => ({ cells, part, grid: Float32Array.from({ length: (cells + 2) ** 2 }, Math.random) }));
  const soft = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (const { cells, part, grid } of layers) {
        const u = (x / size) * cells;
        const v = (y / size) * cells;
        const at = Math.floor(v) * (cells + 2) + Math.floor(u);
        const a = soft(u % 1);
        const b = soft(v % 1);
        sum += part * ((grid[at] * (1 - a) + grid[at + 1] * a) * (1 - b) + (grid[at + cells + 2] * (1 - a) + grid[at + cells + 3] * a) * b);
      }
      image.data.set([112, 146, 166, clamp((sum - 0.42) * 150, 0, 44)], (y * size + x) * 4);
    }
  }
  pen.putImageData(image, 0, 0);
  return canvas;
}

const stretch = (from, count) => Float32Array.from({ length: count }, (_, i) => from[Math.round((i / (count - 1)) * (from.length - 1))]);

export function drifting(layer, flake) {
  const canvas = layer('canvas', 'ny-drifts');
  const pen = canvas.getContext('2d');
  const app = document.getElementById('app');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const picture = flake();
  const grain = texture();
  const toss = tossing();
  let throwing; // { ball, target, side, age } пока снеговик замахивается
  const beds = new Map(); // снег каждой панели. По месту на экране, потому что игра перерисовывает панели
  let balls = []; // все комья. У лежащего снизу below пуст, у остальных это ком под ними
  let bits = []; // летящие хлопья
  let owed = 0; // накопленный снег, которого пока мало на целый хлопок
  let held; // { ball, dx, dy, trail } пока ком в руке
  let before; // где мышка или палец были в прошлый раз
  let unit = 1; // масштаб снега на экране
  let sharp = 1;
  let frame;
  let last = performance.now();

  /* Где сейчас панели */

  const measure = () => {
    const screen = app.lastElementChild?.className.split(' ')[0] ?? '';
    const nodes = [...app.querySelectorAll('.panel, .service')];
    const seen = new Set();
    nodes.forEach((node, i) => {
      const key = `${screen} ${i} ${node.className}`;
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (!box.width || style.visibility !== 'visible') return;
      seen.add(key);
      const zoom = box.width / node.offsetWidth;
      const scale = zoom * style.getPropertyValue('--snow');
      const count = Math.max(8, Math.round(box.width / scale / STEP) + 1);
      let bed = beds.get(key);
      if (!bed) {
        const goal = drifts(key, count);
        beds.set(key, (bed = { goal, snow: goal.map((h) => h * 0.62), swept: new Float64Array(count) }));
      } else if (bed.goal.length !== count) {
        bed.goal = drifts(key, count);
        bed.snow = stretch(bed.snow, count);
        bed.swept = Float64Array.from(stretch(bed.swept, count));
      }
      const was = bed.box;
      const now = { left: box.left + scrollX, top: box.top + scrollY, width: box.width };
      if (was && (was.left !== now.left || was.top !== now.top || was.width !== now.width || bed.scale !== scale)) {
        for (const b of balls) {
          if (b.bed !== bed) continue;
          b.x = now.left + ((b.x - was.left) / was.width) * now.width;
          b.r *= scale / bed.scale;
          b.y += now.top - was.top;
        }
      }
      bed.box = now;
      bed.scale = scale;
      bed.round = (parseFloat(style.borderTopLeftRadius) || 0) * zoom;
      unit = scale;
    });
    for (const [key, bed] of beds) bed.seen = seen.has(key);
    canvas.hidden = !seen.size;
    if (canvas.hidden) { // во время раунда панелей нет, снег ждёт на своём экране
      balls = balls.filter((b) => base(b).bed);
      bits = [];
      held = throwing = undefined;
      toss.stop();
    }
  };

  const place = () => {
    sharp = Math.min(devicePixelRatio, 2);
    const width = document.documentElement.clientWidth;
    const size = [Math.round(width * sharp), Math.round(innerHeight * sharp)];
    if (canvas.hidden) return;
    if (canvas.width !== size[0] || canvas.height !== size[1]) [canvas.width, canvas.height] = size;
    canvas.style.cssText = `top:${scrollY}px;width:${width}px;height:${innerHeight}px`;
  };

  /* Снег на панели */

  const shown = () => [...beds.values()].filter((bed) => bed.seen);
  const column = (bed, x) => clamp(Math.round(((x - bed.box.left) / bed.box.width) * (bed.snow.length - 1)), 0, bed.snow.length - 1);
  const across = (bed) => bed.box.width / (bed.snow.length - 1); // ширина столбика на экране
  /** Кромка панели с учётом скруглённых углов. */
  const edge = (bed, x) => {
    const { left, top, width } = bed.box;
    const r = bed.round;
    const near = clamp(Math.min(x - left, left + width - x), 0, r);
    return top + r - Math.sqrt(Math.max(0, r * r - (r - near) ** 2)) * 0.96;
  };
  const surface = (bed, x) => edge(bed, x) - bed.snow[column(bed, x)] * bed.scale;

  const shed = (x, y, amount, push = 0) => {
    if (calm.matches) return;
    owed += amount / (16 * unit * unit);
    for (; owed >= 1; owed--) {
      if (bits.length < 260) bits.push({ x: x + (Math.random() * 8 - 4) * unit, y: y - Math.random() * 6 * unit, vx: clamp(push, -260, 260) * unit * Math.random() + (Math.random() * 60 - 30) * unit, vy: -Math.random() * 90 * unit, size: (3 + Math.random() ** 2 * 8) * unit, age: 0, life: 0.6 + Math.random() * 0.8 });
    }
    wake();
  };

  /** Насыпать пологой горкой с серединой в x. amount это площадь снега на экране. */
  const pour = (bed, x, amount, wide) => {
    const middle = column(bed, x);
    const reach = Math.max(2, Math.round(Math.max(wide, amount / (PILE * 0.75 * bed.scale)) / across(bed))); // большая куча шире, а не выше
    const part = (i) => (1 + Math.cos((Math.PI * i) / (reach + 1))) / 2;
    let share = 0;
    for (let i = -reach; i <= reach; i++) if (bed.snow[middle + i] !== undefined) share += part(i);
    for (let i = -reach; i <= reach; i++) {
      if (bed.snow[middle + i] === undefined) continue;
      bed.snow[middle + i] = Math.min(PILE, bed.snow[middle + i] + (amount * part(i)) / share / across(bed) / bed.scale);
    }
  };

  /** Снять снег вокруг x и вернуть, сколько сняли. */
  const scoop = (bed, x, wide, part = 1, depth = Infinity) => {
    const now = performance.now();
    let sum = 0;
    for (let i = column(bed, x - wide); i <= column(bed, x + wide); i++) {
      const soft = clamp(1.7 * (1 - Math.abs(bed.box.left + i * across(bed) - x) / wide), 0, 1) * part;
      const taken = Math.min(depth, bed.snow[i] - 0.8) * soft; // тонкая плёнка остаётся
      if (taken <= 0) continue;
      bed.snow[i] -= taken;
      bed.swept[i] = now;
      sum += taken;
    }
    return sum * bed.scale * across(bed);
  };

  /** Крутые горки осыпаются, острые вершины сглаживаются. */
  const settle = (bed) => {
    const steep = STEP * 0.8;
    for (let i = 1; i < bed.snow.length; i++) {
      const over = bed.snow[i] - bed.snow[i - 1];
      if (Math.abs(over) <= steep) continue;
      const move = (over - Math.sign(over) * steep) * 0.35;
      bed.snow[i] -= move;
      bed.snow[i - 1] += move;
    }
    for (let i = 1; i < bed.snow.length - 1; i++) {
      const bend = (bed.snow[i - 1] + bed.snow[i + 1]) / 2 - bed.snow[i];
      if (Math.abs(bend) > 0.12) bed.snow[i] += (bend - Math.sign(bend) * 0.12) * 0.4;
    }
  };

  const grow = (passed) => {
    const now = performance.now();
    for (const bed of beds.values()) {
      bed.goal.forEach((goal, i) => {
        if (now - bed.swept[i] < REST || bed.snow[i] >= goal) return;
        bed.snow[i] = Math.min(goal, bed.snow[i] + passed * (bed.snow[i] < LAYER ? 0.4 : 0.06)); // слой ложится за четверть минуты, сугробы за несколько минут
      });
    }
  };

  /* Комья */

  const onTop = (ball) => balls.find((b) => b.below === ball);
  const base = (ball) => (ball.below ? base(ball.below) : ball);
  const tower = (ball) => { const list = [ball]; for (let b; (b = onTop(list.at(-1))); ) list.push(b); return list; };
  const mass = (r) => Math.PI * r * r;

  const create = (x, y, amount, bed) => {
    const roll = Math.random;
    const ball = { x, y, r: Math.sqrt(amount / Math.PI), vx: 0, vy: 0, turn: roll() * 7, bed, touched: performance.now(), pushed: 0, lumps: Array.from({ length: 11 }, () => 0.965 + roll() * 0.07) };
    balls.push(ball);
    return ball;
  };

  const crumble = (ball, push = 0) => {
    const top = onTop(ball);
    if (top) Object.assign(top, { below: undefined, bed: undefined, vx: push * 0.4, vy: 0 });
    balls = balls.filter((b) => b !== ball);
    if (held?.ball === ball) drop();
    const bed = ball.bed ?? shown().find((s) => ball.x > s.box.left && ball.x < s.box.left + s.box.width && Math.abs(ball.y + ball.r - s.box.top) < ball.r * 1.5);
    if (bed) pour(bed, ball.x, mass(ball.r) * 0.55, ball.r * 1.6);
    for (let i = 0; i < 6; i++) shed(ball.x + (Math.random() * 1.4 - 0.7) * ball.r, ball.y + (Math.random() * 1.4 - 0.7) * ball.r, mass(ball.r) * 0.16, push / unit);
  };

  /** Ком едет по снегу и собирает его. */
  const roll = (ball, dx) => {
    const { bed } = ball;
    const steps = Math.ceil(Math.abs(dx) / (across(bed) * 2)) || 1;
    for (let s = 0; s < steps; s++) {
      ball.x += dx / steps;
      ball.turn += dx / steps / ball.r;
      if (ball.x < bed.box.left - 2 || ball.x > bed.box.left + bed.box.width + 2) {
        ball.bed = undefined; // скатился с края
        return;
      }
      // Ровный слой собирает целиком, а с высокого сугроба только верх, и переезжает его
      const wide = Math.max(5 * bed.scale, ball.r * 0.45);
      const depth = (9 + (ball.r / bed.scale) * 0.25) * Math.min(1, Math.abs(dx / steps) / wide);
      ball.r = Math.sqrt(ball.r ** 2 + scoop(bed, ball.x, wide, 1, depth) / Math.PI);
    }
  };

  /** Где лежит центр кома: он опирается на снег по всей ширине и чуть вдавлен в него. */
  const seat = (ball) => {
    const { bed, r } = ball;
    let y = Infinity;
    for (let i = column(bed, ball.x - r * 0.9); i <= column(bed, ball.x + r * 0.9); i++) {
      const x = bed.box.left + i * across(bed);
      const off = Math.min(Math.abs(x - ball.x), r);
      const high = bed.snow[i] * bed.scale;
      y = Math.min(y, edge(bed, x) - high + Math.min(high * 0.4, 3 * bed.scale) - Math.sqrt(r * r - off * off));
    }
    return y;
  };
  /** Наклон сугроба под комом: больше нуля, если ниже справа. Слой, который ком собирает на ходу, горкой не считается. */
  const tilt = (ball) => {
    const { bed, r } = ball;
    const from = Math.max(bed.box.left, ball.x - r * 0.7);
    const to = Math.min(bed.box.left + bed.box.width, ball.x + r * 0.7);
    const hill = (x) => edge(bed, x) - Math.max(0, bed.snow[column(bed, x)] - 2 * LAYER) * bed.scale;
    return to > from ? (hill(to) - hill(from)) / (to - from) : 0;
  };

  /** Комья не проходят друг в друга: лежащие раздвигаются, снеговик стоит на месте. */
  const part = () => {
    const low = balls.filter((b) => b.bed?.seen);
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < low.length; i++) {
        for (let k = i + 1; k < low.length; k++) {
          const [a, b] = low[i].x <= low[k].x ? [low[i], low[k]] : [low[k], low[i]];
          if (!a.bed || a.bed !== b.bed) continue;
          const room = Math.sqrt(Math.max(0, (a.r + b.r) ** 2 - (a.y - b.y) ** 2));
          const over = room - (b.x - a.x);
          if (over < 0.3) continue;
          const still = [a, b].map((ball) => Boolean(onTop(ball)));
          if (still[0] && still[1]) continue;
          // Толкает тот, кто быстрее, уступает другой
          const share = still[0] ? 0 : still[1] ? 1 : Math.abs(a.vx) > Math.abs(b.vx) + 20 ? 0.1 : Math.abs(b.vx) > Math.abs(a.vx) + 20 ? 0.9 : 0.5;
          if (a.vx > b.vx) {
            const both = still[0] || still[1] ? 0 : (a.vx + b.vx) / 2;
            a.vx = both;
            b.vx = both;
          }
          if (share) roll(a, -over * share);
          if (share < 1) roll(b, over * (1 - share));
          a.touched = b.touched = performance.now();
          moved = true;
        }
      }
    }
    return moved;
  };

  /** Верхний ком, на который можно поставить этот, хоть больший. */
  const rung = (ball, reach) => {
    const mine = tower(ball);
    let best;
    for (const b of balls) {
      if (mine.includes(b) || onTop(b) || !base(b).bed?.seen) continue;
      const far = Math.hypot(ball.x - b.x, ball.y - (b.y - (b.r + ball.r) * 0.84));
      if (ball.y < b.y && far < Math.max(b.r, ball.r) * reach && (!best || far < best.far)) best = { b, far };
    }
    return best?.b;
  };
  const stack = (ball, below) => {
    Object.assign(ball, { below, bed: undefined, vx: 0, vy: 0, touched: performance.now() });
    base(ball).vx = 0;
    base(ball).ready = performance.now() + 700;
  };

  /** Высокий снеговик сразу бросает снежок, потом изредка повторяет. */
  const aim = () => {
    const now = performance.now();
    if (throwing || !toss.free() || held || document.querySelector('dialog[open]')) return;
    const ball = balls.find((b) => b.bed?.seen && now > b.ready && tower(b).length >= TALL);
    if (!ball) return;
    const typing = document.activeElement?.matches('input, textarea');
    const again = ball.thrown === tower(ball).length;
    ball.ready = now + 30000 + Math.random() * 30000;
    if (typing && again) return; // пока человек пишет, не отвлекает
    ball.thrown = tower(ball).length;
    const target = toss.target(sharp);
    if (!target) return;
    throwing = { ball, target, side: target.x + scrollX > ball.x ? 1 : -1, age: 0 };
    wake();
  };
  /** Рука с поднятым снежком: куда она отведена от плеча. Без броска опущена. */
  const arm = (ball, side, b) => {
    const rest = { x: side * b * 0.75, y: -b * (side > 0 ? 0.62 : 0.3) };
    if (throwing?.ball !== ball || throwing.side !== side) return rest;
    const { age } = throwing;
    const up = age < WINDUP ? clamp(age / (WINDUP * 0.6), 0, 1) : Math.max(0, 1 - (age - WINDUP) / 0.14); // замах и резкий бросок
    return { x: rest.x + (side * b * 0.42 - rest.x) * up, y: rest.y + (-b * 1.35 - rest.y) * up };
  };
  const shoulder = (body, side) => ({ x: body.x + side * body.r * 0.86, y: body.y - body.r * 0.2 });
  const palm = (ball) => {
    const body = tower(ball).at(-2);
    const from = shoulder(body, throwing.side);
    const way = arm(ball, throwing.side, body.r);
    return { x: from.x + way.x, y: from.y + way.y, r: body.r * 0.42 * clamp(throwing.age / (WINDUP * 0.5), 0.01, 1) };
  };
  const swing = (passed) => {
    if (!throwing) return false;
    const { ball, target } = throwing;
    if (!balls.includes(ball) || !ball.bed?.seen || tower(ball).length < TALL) {
      throwing = undefined; // снеговика развалили на замахе
      return false;
    }
    const before = throwing.age;
    throwing.age += passed;
    if (before < WINDUP && throwing.age >= WINDUP) {
      const from = palm(ball);
      toss.launch({ x: from.x, y: from.y - scrollY, r: ball.r * 0.35, turn: 0, lumps: ball.lumps }, target);
    }
    if (throwing.age > WINDUP + 0.3) throwing = undefined;
    return true;
  };

  const fly = (ball, passed) => {
    const from = ball.y;
    ball.vy += GRAVITY * unit * passed;
    ball.x += ball.vx * passed;
    ball.y += ball.vy * passed;
    ball.turn += (ball.vx * passed) / ball.r / 2;
    if (ball.x < -ball.r * 2 || ball.x > innerWidth + ball.r * 2) {
      const gone = tower(ball);
      balls = balls.filter((b) => !gone.includes(b));
      return;
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    const hit = balls.find((b) => b !== ball && !b.held && base(b).bed?.seen && base(b) !== ball && Math.hypot(b.x - ball.x, b.y - ball.y) < b.r + ball.r);
    if (hit) {
      const below = speed < HARD * unit && rung(ball, 1);
      if (below) return stack(ball, below);
      if (speed > 420 * unit) {
        const target = tower(hit).at(-1);
        crumble(target, ball.vx);
        return crumble(ball, ball.vx);
      }
      const far = Math.hypot(ball.x - hit.x, ball.y - hit.y) || 1;
      const n = { x: (ball.x - hit.x) / far || 0.1, y: (ball.y - hit.y) / far };
      ball.x = hit.x + n.x * (hit.r + ball.r);
      ball.y = hit.y + n.y * (hit.r + ball.r);
      const into = ball.vx * n.x + ball.vy * n.y;
      if (into < 0) {
        ball.vx -= 1.3 * into * n.x;
        ball.vy -= 1.3 * into * n.y;
      }
      ball.vx += (Math.sign(n.x) || 1) * 30 * unit; // на макушке не застревает
    }
    const foot = ball.r * 0.9;
    for (const bed of shown()) {
      const ground = edge(bed, ball.x);
      if (ball.vy <= 0 || ball.x < bed.box.left || ball.x > bed.box.left + bed.box.width || from + foot > ground + 4 * unit || ball.y + foot < ground - bed.snow[column(bed, ball.x)] * bed.scale * 0.5) continue;
      ball.bed = bed;
      if (speed > HARD * unit) return crumble(ball, ball.vx);
      shed(ball.x, ground, speed * 0.12 * unit);
      ball.vy = 0;
      ball.touched = performance.now();
      return;
    }
    if (ball.y > scrollY + innerHeight - ball.r * 0.7) crumble(ball, ball.vx);
  };

  /* Что меняется за кадр. Возвращает, есть ли ещё что показывать */
  const step = (passed) => {
    let busy = Boolean(held) || bits.length > 0;
    if (held) {
      const { ball } = held;
      const { x, y } = held.to;
      ball.turn += (x - ball.x) / ball.r / 6;
      ball.x += (x - ball.x) * Math.min(1, passed * 40);
      ball.y += (y - ball.y) * Math.min(1, passed * 40);
      const mine = tower(ball);
      for (const other of balls) { // обходит лежащие комья поверху
        if (mine.includes(other) || !base(other).bed?.seen) continue;
        const far = Math.hypot(ball.x - other.x, ball.y - other.y) || 1;
        if (far >= ball.r + other.r) continue;
        const n = { x: (ball.x - other.x) / far, y: Math.min(-0.35, (ball.y - other.y) / far) };
        const long = Math.hypot(n.x, n.y);
        ball.x = other.x + (n.x / long) * (ball.r + other.r);
        ball.y = other.y + (n.y / long) * (ball.r + other.r);
      }
    }
    for (const ball of [...balls]) {
      if (!balls.includes(ball) || ball.below || ball.held) continue;
      if (!ball.bed) {
        fly(ball, passed);
        busy = true;
        continue;
      }
      if (!ball.bed.seen) continue;
      const slope = onTop(ball) || performance.now() - ball.pushed < 90 ? 0 : tilt(ball);
      if (Math.abs(slope) > (Math.abs(ball.vx) > 3 ? 0.12 : 0.4)) ball.vx += clamp(slope, -1, 1) * GRAVITY * unit * 0.4 * passed; // с горки едет, в горку тормозит
      if (Math.abs(ball.vx) > 3) {
        ball.vx *= Math.exp(-passed * 2.4);
        roll(ball, ball.vx * passed);
        busy = true;
      } else ball.vx = 0;
      if (ball.bed && balls.includes(ball)) {
        const y = seat(ball);
        if (Math.abs(ball.y - y) > 0.2) busy = true;
        ball.y += (y - ball.y) * Math.min(1, passed * 22);
      }
    }
    if (part()) busy = true;
    for (const ball of balls) {
      if (!ball.below) continue;
      const { below } = ball;
      const to = { x: below.x + (ball.lean ??= Math.random() * 0.08 - 0.04) * ball.r, y: below.y - (below.r + ball.r) * 0.84 };
      if (Math.hypot(to.x - ball.x, to.y - ball.y) > 0.2) busy = true;
      const pull = Math.min(1, passed * (base(ball).held ? 60 : 20));
      ball.x += (to.x - ball.x) * pull;
      ball.y += (to.y - ball.y) * pull;
      ball.turn -= Math.atan2(Math.sin(ball.turn), Math.cos(ball.turn)) * pull;
    }
    if (swing(passed)) busy = true;
    if (toss.step(passed, sharp, ({ x, y, r }) => { for (let i = 0; i < 16; i++) shed(x + (Math.random() * 2 - 1) * r, y + scrollY + (Math.random() * 2 - 1) * r, 60 * unit * unit, (Math.random() * 2 - 1) * 260); })) busy = true;
    bits = bits.filter((b) => (b.age += passed) < b.life);
    for (const b of bits) {
      b.vy += 620 * unit * passed;
      b.vx *= 1 - 1.8 * passed;
      b.vy *= 1 - 1.5 * passed;
      b.x += b.vx * passed;
      b.y += b.vy * passed;
    }
    shown().forEach(settle);
    return busy;
  };

  /** Брошенные комья понемногу тают и ложатся обратно слоем. */
  const melt = (passed) => {
    const now = performance.now();
    for (const ball of balls) {
      if (!ball.bed?.seen || onTop(ball) || now - ball.touched < MELT) continue;
      const r = ball.r - passed * 0.9 * ball.bed.scale;
      if (r < 3 * ball.bed.scale) balls = balls.filter((b) => b !== ball);
      else {
        pour(ball.bed, ball.x, (mass(ball.r) - mass(r)) * 0.8, ball.r * 2.5);
        ball.r = r;
      }
    }
  };

  /* Рисунок */

  const drawBed = (bed) => {
    const { snow, scale: s } = bed;
    const wide = across(bed);
    const count = snow.length;
    const { left, top } = bed.box;
    const upper = new Path2D();
    const high = (i) => snow[i] * s * Math.min(1, 0.2 + (Math.min(i, count - 1 - i) * STEP) / 24); // к углам слой сходит на нет
    const xs = Array.from(snow, (_, i) => left + i * wide);
    const brim = xs.map((x) => edge(bed, x));
    const lip = (i) => Math.min(high(i) * 0.55, 9 * s) * (0.72 + 0.28 * Math.sin(i * 0.23 + left) * Math.sin(i * 0.087 + 1)) + Math.min(high(i), s);
    for (let i = 0; i < count; i++) upper.lineTo(xs[i], brim[i] - high(i));
    for (let i = count - 1; i >= 0; i--) upper.lineTo(xs[i], brim[i] + (high(i) < 0.4 * s ? 0 : lip(i)));
    upper.closePath();
    // Тень на панели
    pen.save();
    pen.translate(0, 2.4 * s);
    pen.fillStyle = '#0b120952';
    pen.fill(upper);
    pen.restore();
    pen.save();
    pen.clip(upper);
    const tone = pen.createLinearGradient(0, top - 16 * s, 0, top + 9 * s);
    tone.addColorStop(0, '#ffffff');
    tone.addColorStop(0.55, '#f6f9f8');
    tone.addColorStop(0.8, '#dbe6ea');
    tone.addColorStop(1, '#a9c0cb');
    pen.fillStyle = tone;
    pen.fillRect(left - 4, top - (PILE + 4) * s, bed.box.width + 8, (PILE + 44) * s);
    // Свет слева сверху: правые склоны сугробов в голубой тени
    pen.fillStyle = '#7f9fb2';
    for (let i = 0; i < count; i++) {
      const from = Math.max(0, i - 5);
      const to = Math.min(count - 1, i + 5);
      const slope = (snow[from] - snow[to]) / ((to - from) * STEP);
      if (slope <= 0.02) continue;
      pen.globalAlpha = Math.min(0.32, slope * 0.5);
      pen.fillRect(xs[i] - wide / 2, brim[i] - high(i) + 1.2 * s, wide, high(i) + 10 * s);
    }
    pen.globalAlpha = 1;
    // Блик по гребню
    pen.beginPath();
    for (let i = 0; i < count; i++) pen.lineTo(xs[i], brim[i] - high(i) + 0.8 * s);
    pen.strokeStyle = '#fffffff2';
    pen.lineWidth = 2 * s;
    pen.stroke();
    pen.restore();
  };

  const drawBall = (ball) => {
    const { x, y, r } = ball;
    pen.save();
    pen.translate(x, y);
    const outline = new Path2D();
    const n = ball.lumps.length;
    const spot = (i) => { const a = (i / n) * Math.PI * 2 + ball.turn; const far = r * ball.lumps[(i + n) % n]; return [Math.cos(a) * far, Math.sin(a) * far]; };
    for (let i = 0; i <= n; i++) {
      const [ax, ay] = spot(i);
      const [bx, by] = spot(i + 1);
      if (!i) outline.moveTo((ax + bx) / 2, (ay + by) / 2);
      else outline.quadraticCurveTo(ax * 1.04, ay * 1.04, (ax + bx) / 2, (ay + by) / 2);
    }
    pen.save();
    pen.translate(0, 0.07 * r + 1);
    pen.fillStyle = '#0b120933';
    pen.fill(outline);
    pen.restore();
    const tone = pen.createRadialGradient(-r * 0.38, -r * 0.45, r * 0.1, -r * 0.15, -r * 0.18, r * 1.25);
    tone.addColorStop(0, '#ffffff');
    tone.addColorStop(0.5, '#f3f7f7');
    tone.addColorStop(0.78, '#cfdde3');
    tone.addColorStop(1, '#93afbd');
    pen.fillStyle = tone;
    pen.fill(outline);
    pen.clip(outline);
    pen.rotate(ball.turn);
    pen.drawImage(grain, -r * 1.05, -r * 1.05, r * 2.1, r * 2.1);
    pen.restore();
  };

  const dot = (x, y, r, color) => {
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, r, 0, 7);
    pen.fill();
  };
  /** Из двух и больше комьев получается снеговик: лицо и руки, с трёх ещё и шарф. */
  const dress = (list) => {
    const head = list.at(-1);
    const body = list.at(-2);
    const { x, y, r } = head;
    const b = body.r;
    pen.lineCap = pen.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const from = shoulder(body, side);
      const way = arm(list[0], side, b);
      const fork = { x: from.x + way.x * 0.64, y: from.y + way.y * 0.64 };
      pen.strokeStyle = '#4b3420';
      pen.lineWidth = Math.max(1.2, b * 0.09);
      pen.beginPath();
      pen.moveTo(from.x, from.y);
      pen.lineTo(from.x + way.x, from.y + way.y);
      pen.moveTo(fork.x, fork.y);
      pen.lineTo(fork.x + side * b * 0.3, fork.y + b * 0.18);
      pen.stroke();
    }
    if (throwing?.ball === list[0] && throwing.age < WINDUP) drawBall({ ...palm(list[0]), turn: 0, lumps: body.lumps });
    if (list.length > 2) {
      const neck = y + r * 0.8;
      pen.strokeStyle = '#9c2233';
      pen.lineWidth = r * 0.34;
      pen.lineCap = 'butt';
      pen.beginPath();
      pen.moveTo(x + r * 0.3, neck + r * 0.05);
      pen.lineTo(x + r * 0.5, neck + r * 0.95);
      pen.stroke();
      pen.lineCap = 'round';
      pen.strokeStyle = '#c93a4a';
      pen.beginPath();
      pen.moveTo(x - r * 0.68, neck - r * 0.12);
      pen.quadraticCurveTo(x, neck + r * 0.22, x + r * 0.68, neck - r * 0.12);
      pen.stroke();
    }
    // Смотрит туда, где мышка или палец, а при броске прямо на игрока
    const aim = throwing?.ball === list[0] ? { x: 0, y: 0 } : { x: ((before?.x ?? x + 90) - x) / (110 * unit), y: ((before?.y ?? y) - y) / (110 * unit) };
    const far = Math.max(1, Math.hypot(aim.x, aim.y));
    head.look ??= { x: 0, y: 0 };
    head.look.x += (aim.x / far - head.look.x) * 0.14;
    head.look.y += (aim.y / far - head.look.y) * 0.14;
    const { look } = head;
    const face = { x: x + look.x * 0.26 * r, y: y + (look.y * 0.24 - 0.02) * r };
    for (const side of [-1, 1]) dot(face.x + side * 0.31 * (1 - Math.abs(look.x) * 0.12) * r, face.y - r * 0.16, Math.max(1, r * 0.1), '#2a2a26');
    // Морковка: круглое основание и кончик в сторону взгляда
    const root = { x: face.x, y: face.y + r * 0.12 };
    const tip = { x: root.x + look.x * 0.72 * r, y: root.y + look.y * 0.5 * r };
    const long = Math.hypot(tip.x - root.x, tip.y - root.y) || 1;
    const wide = { x: (-(tip.y - root.y) / long) * 0.1 * r, y: ((tip.x - root.x) / long) * 0.1 * r };
    dot(root.x, root.y, r * 0.1, '#e2703a');
    pen.beginPath();
    pen.moveTo(root.x + wide.x, root.y + wide.y);
    pen.lineTo(tip.x, tip.y);
    pen.lineTo(root.x - wide.x, root.y - wide.y);
    pen.closePath();
    pen.fill();
  };

  const draw = () => {
    if (canvas.hidden) return;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.setTransform(sharp, 0, 0, sharp, 0, -scrollY * sharp);
    shown().forEach(drawBed);
    const flying = (ball) => { const b = base(ball); return b.held || !b.bed; };
    for (const ball of balls.filter((b) => !b.below).sort((a, b) => flying(a) - flying(b))) {
      if (ball.bed && !ball.bed.seen) continue;
      const list = tower(ball);
      list.forEach(drawBall);
      if (list.length > 1) dress(list);
    }
    for (const b of bits) {
      pen.globalAlpha = Math.min(1, (1 - b.age / b.life) * 2);
      pen.drawImage(picture, b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    }
    pen.globalAlpha = 1;
    toss.draw(pen, sharp, scrollY, drawBall);
  };

  /* Кадры идут, только пока что-то движется, в покое снег растёт раз в секунду */

  const tick = (now) => {
    const passed = clamp((now - last) / 1000, 0, 0.034);
    last = now;
    const busy = step(passed);
    draw();
    frame = busy || now - stirred < 400 ? requestAnimationFrame(tick) : undefined;
  };
  let stirred = 0; // когда снег трогали
  const wake = () => {
    stirred = performance.now();
    if (frame) return;
    last = stirred;
    frame = requestAnimationFrame(tick);
  };
  const refresh = () => {
    measure();
    place();
    draw();
  };
  setInterval(() => {
    if (document.hidden) return;
    grow(1);
    melt(1);
    aim();
    if (frame) measure();
    else refresh();
  }, 1000);

  /* Мышка и палец. На кнопке снег не трогается, но ком, который её закрыл, берётся: иначе его не скинуть */

  const at = (e) => ({ x: e.clientX + scrollX, y: e.clientY + scrollY, t: performance.now() });
  const under = (p, slack) => balls.filter((b) => (base(b).bed?.seen || !base(b).bed) && Math.hypot(b.x - p.x, b.y - p.y) < b.r + slack).at(-1);
  const bedAt = (p, below = 7) => shown().find((bed) => p.x > bed.box.left && p.x < bed.box.left + bed.box.width && p.y > surface(bed, p.x) - 5 * bed.scale && p.y < edge(bed, p.x) + below * bed.scale);

  /** Снеговик рассыпается в большую кучу, из неё можно катать снова. */
  const tumble = (ball) => {
    const list = tower(ball);
    balls = balls.filter((b) => !list.includes(b));
    pour(ball.bed, ball.x, list.reduce((sum, b) => sum + mass(b.r), 0) * 0.85, ball.r * 4);
    for (const b of list) for (let i = 0; i < 4; i++) shed(b.x + (Math.random() * 2 - 1) * b.r, b.y, mass(b.r) * 0.1);
    wake();
    return true;
  };

  /** Взять ком (со всем, что на нём стоит) или зачерпнуть снег. */
  const grab = (p, slack = 6) => {
    let ball = under(p, slack);
    if (!ball) {
      const bed = bedAt(p);
      if (!bed) return false;
      const wide = 17 * bed.scale;
      let there = 0;
      for (let i = column(bed, p.x - wide); i <= column(bed, p.x + wide); i++) there += bed.snow[i] * bed.scale * across(bed);
      if (there < mass(LEAST * bed.scale) * 0.5) return false;
      ball = create(p.x, p.y, Math.max(mass(LEAST * bed.scale), scoop(bed, p.x, wide) * 1.1));
    }
    if (ball.bed && onTop(ball)) return tumble(ball);
    if (ball.below) ball.below.touched = performance.now();
    Object.assign(ball, { below: undefined, bed: undefined, held: true, vx: 0, vy: 0 });
    held = { ball, dx: ball.x - p.x, dy: ball.y - p.y, to: { x: ball.x, y: ball.y }, trail: [p] };
    wake();
    return true;
  };
  const carry = (p) => {
    held.to = { x: p.x + held.dx, y: p.y + held.dy };
    held.trail = [...held.trail.filter((old) => p.t - old.t < 90), p];
    wake();
  };
  /** Отпустить: на ходу ком летит, медленно он встаёт на ком под ним или просто падает. */
  function drop() {
    const { ball, trail, to } = held;
    held = undefined;
    ball.held = false;
    ball.touched = performance.now();
    if (!balls.includes(ball)) return;
    const a = trail[0];
    const b = trail.at(-1);
    const time = Math.max(16, performance.now() - a.t) / 1000;
    const top = 1900 * unit;
    ball.vx = clamp((b.x - a.x) / time, -top, top);
    ball.vy = clamp((b.y - a.y) / time, -top, top);
    if (Math.hypot(ball.vx, ball.vy) < 330 * unit) {
      Object.assign(ball, { x: to.x, y: to.y, vx: ball.vx * 0.3, vy: 0 });
      const below = rung(ball, 1.35);
      if (below) stack(ball, below);
    }
    wake();
  }

  /** Толкать: снег сгребается вперёд, из горки сразу получается ком и катится под мышкой. */
  const push = (from, to) => {
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    const steps = Math.min(600, Math.ceil(far / (4 * unit)) || 1);
    const speed = clamp((to.x - from.x) / clamp((to.t - from.t) / 1000, 0.008, 0.05), -900 * unit, 900 * unit);
    const side = Math.sign(to.x - from.x);
    const along = Math.abs(to.x - from.x) > Math.abs(to.y - from.y) * 0.6;
    const level = Math.abs(to.x - from.x) > Math.abs(to.y - from.y) * 1.5;
    for (let s = 1; s <= steps; s++) {
      const p = { x: from.x + ((to.x - from.x) * s) / steps, y: from.y + ((to.y - from.y) * s) / steps };
      let pushed = false;
      for (const ball of [...balls]) {
        // Толкается от самого края и только туда, куда идёт мышка. Сверху и наискосок её можно подвести к кому, не сдвинув его
        if (!ball.bed?.seen || onTop(ball) || !level) continue;
        const high = p.y - ball.y;
        if (high < ball.r * -0.4 || p.y > edge(ball.bed, ball.x) + BELOW * unit) continue;
        const rim = Math.sqrt(ball.r ** 2 - Math.min(Math.abs(high), ball.r * 0.5) ** 2);
        const gap = (ball.x - p.x) * side;
        if (gap > rim || gap < -rim * 0.2) continue;
        const move = Math.abs(to.x - from.x) / steps;
        ball.vx = Math.abs(speed) < 150 * unit ? 0 : speed * 0.5; // от медленной мышки не убегает, его легко взять
        ball.touched = ball.pushed = performance.now();
        roll(ball, Math.min(rim - gap, move * 1.5) * side); // мышка вошла сверху: ком едет вместе с ней, а не отпрыгивает
        part();
        wake();
        pushed = true;
      }
      if (pushed) continue; // снег собирает сам ком
      const bed = bedAt(p, BELOW);
      if (!bed) continue;
      const k = bed.scale;
      const taken = scoop(bed, p.x, 8 * k, along ? 0.9 : 0.6);
      if (taken < 0.4 * k * k) continue;
      wake();
      if (calm.matches) continue;
      if (!along) {
        pour(bed, p.x - 13 * k, taken * 0.4, 7 * k);
        pour(bed, p.x + 13 * k, taken * 0.4, 7 * k);
        shed(p.x, surface(bed, p.x), taken * 0.2);
        continue;
      }
      shed(p.x, bed.box.top, taken * 0.08, speed / unit / 3);
      const ahead = p.x + side * 15 * k;
      if (ahead < bed.box.left || ahead > bed.box.left + bed.box.width) {
        shed(p.x, bed.box.top, taken * 0.9, speed / unit / 2); // за краем снег осыпается
        continue;
      }
      pour(bed, ahead, taken * 0.92, 9 * k);
      let heap = 0;
      for (let i = column(bed, ahead - 13 * k); i <= column(bed, ahead + 13 * k); i++) heap += bed.snow[i] * k * across(bed);
      if (heap < mass((LEAST + 0.5) * k) || balls.some((b) => b.bed === bed && Math.abs(b.x - ahead) < b.r + 10 * k)) continue;
      const amount = scoop(bed, ahead, 16 * k);
      if (amount < mass(LEAST * k)) pour(bed, ahead, amount, 9 * k);
      else {
        const ball = create(ahead, 0, amount, bed);
        ball.y = seat(ball);
        ball.vx = speed * 0.3;
      }
    }
  };

  let away = true; // мышка была за окном, и её путь оттуда снег не толкает
  document.documentElement.addEventListener('mouseleave', () => (away = true));
  let finger = 0; // когда был палец: после касания браузер шлёт ещё и события мыши
  const free = (e) => !document.querySelector('dialog[open]') && (!e.target.closest?.(BUSY) || Boolean(under(at(e.touches?.[0] ?? e), -2 * unit)));
  let taken = false; // это нажатие досталось кому, кнопка под ним его не получит
  addEventListener('pointerdown', (e) => {
    taken = !calm.matches && !e.button && !document.querySelector('dialog[open]') && Boolean(under(at(e), -2 * unit));
    if (taken) e.stopPropagation();
  }, true);
  addEventListener('click', (e) => {
    if (!taken || !e.detail) return; // detail 0 у нажатия с клавиатуры
    taken = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
  addEventListener('mousemove', (e) => {
    if (e.timeStamp - finger < 900) return;
    const p = at(e);
    if (held && !e.buttons) drop();
    if (held) carry(p);
    else {
      if (before && !away && !e.buttons && !document.querySelector('dialog[open]')) push(before, p);
      const near = free(e) && (under(p, 6) || bedAt(p));
      document.documentElement.classList.toggle('ny-hand', Boolean(near));
      document.documentElement.classList.toggle('ny-ball', Boolean(near && !calm.matches && under(p, -2 * unit)));
    }
    document.documentElement.classList.toggle('ny-hold', Boolean(held));
    before = p;
    away = false;
    if (balls.some((b) => b.below)) wake(); // снеговик поворачивается за мышкой
  }, { passive: true });
  addEventListener('mousedown', (e) => {
    if (e.button || e.timeStamp - finger < 900 || calm.matches || !free(e) || !grab(at(e))) return;
    e.preventDefault(); // чтобы вместо броска не выделялся текст
    document.documentElement.classList.add('ny-hold');
  });
  addEventListener('mouseup', () => {
    if (held) drop();
    document.documentElement.classList.remove('ny-hold');
  });

  // Палец: ком берётся сразу, со слоя снег сдвигается вбок или зачерпывается вверх. Прокрутка в остальных местах как была
  let touch;
  addEventListener('touchstart', (e) => {
    finger = e.timeStamp;
    touch = undefined;
    if (held) drop();
    if (e.touches.length > 1) return;
    const p = at(e.touches[0]);
    before = p;
    if (!free(e)) return;
    touch = { start: p };
    if (!calm.matches && under(p, 7) && grab(p, 7)) e.preventDefault();
    else if (!bedAt(p)) touch = undefined;
  }, { passive: false });
  addEventListener('touchmove', (e) => {
    finger = e.timeStamp;
    const p = at(e.touches[0]);
    if (held) {
      e.preventDefault();
      carry(p);
    } else {
      if (touch && !touch.way) {
        const dx = p.x - touch.start.x;
        const dy = p.y - touch.start.y;
        if (Math.hypot(dx, dy) > 5) {
          touch.way = Math.abs(dx) > Math.abs(dy) ? 'push' : 'scroll';
          const still = document.documentElement.scrollHeight <= innerHeight + 2; // прокручивать нечего
          if (touch.way === 'scroll' && dy < 0 && still && !calm.matches && grab(touch.start)) carry(p);
        }
      }
      if (touch?.way === 'push') e.preventDefault();
      if (!document.querySelector('dialog[open]')) push(before, p);
    }
    before = p;
  }, { passive: false });
  const lift = (e) => {
    finger = e.timeStamp;
    if (held) drop();
  };
  addEventListener('touchend', lift);
  addEventListener('touchcancel', lift);

  /* Игра перерисовала экран: снег встаёт на новые места в том же кадре */
  const sizes = new ResizeObserver(refresh);
  const watch = () => {
    sizes.disconnect();
    sizes.observe(app);
    for (const node of app.querySelectorAll('.panel, .service')) sizes.observe(node);
  };
  new MutationObserver((list) => {
    if (list.some((m) => m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1))) watch();
    refresh();
  }).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  addEventListener('resize', refresh);
  addEventListener('scroll', () => frame ? place() : refresh(), { passive: true });
  watch();
  refresh();
}
