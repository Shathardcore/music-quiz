// Новогоднее оформление. Живёт отдельно от игры: ничего из неё не вызывает, и игра о нём не знает.
// Выключается в js/config.js (NEW_YEAR). Здесь снегопад, гирлянда и смахивание сугробов, сами сугробы и колпак рисует newyear.css.
import { NEW_YEAR } from './config.js';

const COLORS = ['#ffd45e', '#ff7a5c', '#b5e36a', '#8fd0ea'];

/** Слой позади игры: не ловит нажатия и не виден программам чтения с экрана. */
function layer(tag, name) {
  const node = document.createElement(tag);
  node.className = name;
  node.setAttribute('aria-hidden', 'true');
  document.documentElement.append(node); // после body, чтобы лечь поверх его зернистого фона
  return node;
}

function garland() {
  const box = layer('div', 'ny-garland');
  let drawn = 0;
  const draw = () => {
    if (innerWidth === drawn) return;
    drawn = innerWidth;
    const scale = drawn > 760 ? 1 : 0.6; // на телефоне шапка ближе к краю, крупные лампочки легли бы на текст
    const width = drawn / scale;
    const count = Math.max(2, Math.round(width / 210));
    const span = width / count;
    const bulbs = Math.max(4, Math.round(span / 36));
    let wire = 'M0 2';
    let lamps = '';
    for (let i = 0; i < count; i++) {
      const sag = 26 + (i % 2) * 8; // провода висят чуть по-разному
      wire += `Q${(i + 0.5) * span} ${2 + sag} ${(i + 1) * span} 2`;
      for (let k = 0; k < bulbs; k++) {
        const at = (k + 0.5) / bulbs;
        const x = (i + at) * span;
        const y = 2 + 2 * at * (1 - at) * sag;
        const n = i * bulbs + k;
        const tilt = (at - 0.5) * 40;
        lamps += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})" fill="${COLORS[n % 4]}"><g class="ny-light" style="--turn:${n % 4}"><circle cy="9" r="15" opacity=".12"/><circle cy="9" r="9.500" opacity=".22"/></g><path d="M0 3C4 6 4.500 9 3.600 12Q2.400 15.500 0 17Q-2.400 15.500-3.600 12C-4.500 9-4 6 0 3"/><path d="M-1.300 7.500Q-2.200 10-1.200 12.500" fill="none" stroke="#fff" stroke-opacity=".7" stroke-linecap="round"/><rect x="-2.300" y="-1" width="4.600" height="5" rx="1" fill="#1a2414"/></g>`;
      }
    }
    box.innerHTML = `<svg width="${drawn}" height="${44 * scale}" viewBox="0 0 ${width} 44"><path d="${wire}" fill="none" stroke="#141b11" stroke-width="2"/>${lamps}</svg>`;
  };
  draw();
  addEventListener('resize', draw);
}

/** Мягкая снежинка рисуется один раз, потом только копируется. */
function flake() {
  const node = document.createElement('canvas');
  node.width = node.height = 32;
  const pen = node.getContext('2d');
  const glow = pen.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, '#fffdf2');
  glow.addColorStop(0.45, '#fffdf2e6');
  glow.addColorStop(1, '#fffdf200');
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 32, 32);
  return node;
}

function snow() {
  const canvas = layer('canvas', 'ny-snow');
  const pen = canvas.getContext('2d');
  const picture = flake();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let flakes = [];
  let width, height, frame, last;

  // depth: 0 далеко (мелкая, медленная, бледная), 1 близко. Место хранится в долях окна и переживает его поворот.
  const create = () => {
    const depth = Math.random() ** 1.6;
    return { x: Math.random(), y: Math.random(), size: 4 + depth * 9, speed: 16 + depth * 34, alpha: 0.3 + depth * 0.35, sway: 6 + Math.random() * 16, pace: 0.3 + Math.random() * 0.5, phase: Math.random() * 7 };
  };
  const resize = () => {
    width = innerWidth;
    height = innerHeight;
    const sharp = Math.min(devicePixelRatio, width > 1000 ? 1 : 2); // снежинки размыты, большому экрану чёткость не нужна
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    const count = Math.round(Math.min(130, Math.max(35, (width * height) / 9000)));
    flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? create());
  };
  const draw = (now) => {
    frame = requestAnimationFrame(draw);
    const passed = Math.min(0.1, (now - (last ?? now)) / 1000); // после свёрнутой вкладки снег не прыгает
    last = now;
    pen.clearRect(0, 0, width, height);
    for (const f of flakes) {
      f.y += (f.speed * passed) / height;
      if (f.y > 1.03) Object.assign(f, create(), { y: -0.03 });
      pen.globalAlpha = f.alpha;
      pen.drawImage(picture, f.x * width + Math.sin((now / 1000) * f.pace + f.phase) * f.sway - f.size / 2, f.y * height - f.size / 2, f.size, f.size);
    }
  };
  const start = () => {
    cancelAnimationFrame(frame);
    last = undefined;
    canvas.hidden = calm.matches;
    if (!calm.matches) frame = requestAnimationFrame(draw);
  };
  resize();
  start();
  addEventListener('resize', resize);
  calm.addEventListener('change', start);
}

const COLUMNS = 120; // на столько столбиков делится сугроб по ширине
const LIE = 5000; // сколько миллисекунд расчищенное место остаётся чистым
const GROW = 14000; // за сколько снег нарастает целиком
const CAP = { width: 436, height: 44, above: 18, beside: 8, corner: 90 }; // размеры картинки сугроба, как в newyear.css

/** Сугробы можно смахнуть мышкой или пальцем: снег осыпается хлопьями и понемногу нарастает снова. */
function sweeping() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const cuts = new Map(); // какой сугроб → что с него смахнули. По месту на экране, потому что игра перерисовывает панели
  const phase = Math.random() * 9;
  const rough = Array.from({ length: COLUMNS }, (_, i) => 0.5 + 0.3 * Math.sin(i * 0.31 + phase) + 0.2 * Math.sin(i * 0.83 + phase * 2)); // нарастает неровно
  const dust = dusting();
  const caps = () => [...document.querySelectorAll('.panel, .service')].map((node, i) => ({ node, key: `${i} ${node.className}` }));

  const show = ({ node, key }) => {
    const cut = cuts.get(key);
    if (!cut) {
      node.style.removeProperty('--snow-cut');
      return;
    }
    // Слой тает к кромке панели сверху и снизу, поэтому у расчищенного места пологие края, а новый снег растёт от кромки
    const edge = (CAP.above / CAP.height) * 100;
    const point = (i, y) => `${((i / (COLUMNS - 1)) * 100).toFixed(1)}% ${y.toFixed(1)}%`;
    const over = Array.from(cut.gone, (gone, i) => point(i, gone * edge));
    const under = Array.from(cut.gone, (gone, i) => point(i, 100 - gone * (100 - edge))).reverse();
    node.style.setProperty('--snow-cut', `polygon(${[...over, ...under].join()})`);
  };

  const observer = new MutationObserver(() => caps().forEach(show)); // новая панель сразу появляется расчищенной
  let timer;
  let last;
  const grow = () => {
    const now = performance.now();
    const step = (now - last) / GROW;
    last = now;
    for (const [key, cut] of cuts) {
      if (now - cut.at < LIE) continue;
      let left = 0;
      cut.gone.forEach((gone, i) => (left = Math.max(left, cut.gone[i] = Math.max(0, gone - step * (0.8 + rough[i] * 0.4)))));
      if (!left || calm.matches) cuts.delete(key);
    }
    caps().forEach(show);
    if (cuts.size) timer = setTimeout(grow, 120);
    else {
      timer = undefined;
      observer.disconnect();
    }
  };
  const wake = () => {
    if (timer) return;
    last = performance.now();
    timer = setTimeout(grow, 120);
    observer.observe(document.getElementById('app'), { childList: true, subtree: true });
  };

  const sweep = (from, to) => {
    for (const cap of caps()) {
      const box = cap.node.getBoundingClientRect();
      const near = (p) => p.y > box.top - 30 && p.y < box.top + 24;
      if (!box.width || (!near(from) && !near(to) && (from.y < box.top) === (to.y < box.top))) continue;
      const style = getComputedStyle(cap.node);
      if (style.visibility !== 'visible') continue;
      const scale = (box.width / cap.node.offsetWidth) * style.getPropertyValue('--snow'); // экранных точек в точке картинки
      const left = box.left - CAP.beside * scale;
      const width = box.width + 2 * CAP.beside * scale;
      const thick = thickness(getComputedStyle(cap.node, '::before').borderImageSource);
      const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 5) || 1;
      for (let s = 0; s <= steps; s++) {
        const x = from.x + ((to.x - from.x) * s) / steps;
        const y = from.y + ((to.y - from.y) * s) / steps;
        if (y < box.top - CAP.above * scale - 3 || y > box.top + 12 * scale || x < left - 8 || x > left + width + 8) continue;
        const cut = cuts.get(cap.key) ?? { gone: new Float32Array(COLUMNS) };
        let touched = false;
        for (let i = 0; i < COLUMNS; i++) {
          const at = (i / (COLUMNS - 1)) * width;
          const gone = Math.min(1, Math.max(0, 1.6 - Math.abs(left + at - x) / 13));
          const fresh = gone - cut.gone[i];
          if (fresh <= 0) continue;
          touched = true;
          cut.gone[i] = gone;
          if (!calm.matches) dust.shed(left + at, box.top, fresh * thick(at / scale, width / scale) * scale * (width / COLUMNS), { x: to.x - from.x, y: to.y - from.y });
        }
        if (!touched && !cuts.has(cap.key)) continue;
        cut.at = performance.now();
        cuts.set(cap.key, cut);
      }
      if (cuts.has(cap.key)) {
        show(cap);
        wake();
      }
    }
  };

  // Слушаем весь документ и ничего не отменяем: кнопки, выделение и прокрутка работают как без снега
  let before;
  const move = (e, { clientX: x, clientY: y }) => {
    const now = { x, y, t: e.timeStamp };
    if (!e.target.closest?.('dialog')) sweep(before && now.t - before.t < 120 ? before : now, now);
    before = now;
  };
  addEventListener('pointermove', (e) => e.pointerType !== 'touch' && move(e, e), { passive: true });
  addEventListener('touchstart', (e) => (before = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp }), { passive: true });
  addEventListener('touchmove', (e) => move(e, e.touches[0]), { passive: true });
}

const profiles = new Map();
/** Толщина снега в каждом месте картинки: с голой кромки хлопья не сыплются. */
function thickness(source) {
  if (!profiles.has(source)) {
    profiles.set(source, null);
    const picture = new Image();
    picture.onload = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: CAP.width, height: CAP.height });
      const pen = canvas.getContext('2d');
      pen.drawImage(picture, 0, 0, CAP.width, CAP.height);
      const { data } = pen.getImageData(0, 0, CAP.width, CAP.height);
      profiles.set(source, Array.from({ length: CAP.width }, (_, x) => {
        let sum = 0;
        for (let y = 0; y < CAP.height; y++) if (data[(y * CAP.width + x) * 4 + 3] > 200) sum++;
        return sum;
      }));
    };
    picture.src = source.slice(5, -2); // url("…")
  }
  const profile = profiles.get(source);
  return (at, width) => {
    if (!profile) return 4;
    const { corner } = CAP;
    const x = at < corner ? at : at > width - corner ? CAP.width - (width - at) : corner + ((at - corner) / (width - 2 * corner)) * (CAP.width - 2 * corner);
    return profile[Math.min(CAP.width - 1, Math.max(0, Math.round(x)))];
  };
}

/** Хлопья осыпавшегося снега. Холст поверх игры появляется, только пока они летят. */
function dusting() {
  const canvas = layer('canvas', 'ny-dust');
  const pen = canvas.getContext('2d');
  const picture = flake();
  let bits = [];
  let owed = 0; // накопленный снег, которого пока мало на целый хлопок
  let last;
  canvas.hidden = true;

  const draw = (now) => {
    const passed = Math.min(0.05, (now - last) / 1000);
    last = now;
    pen.clearRect(0, 0, innerWidth, innerHeight);
    bits = bits.filter((b) => (b.age += passed) < b.life && b.y < innerHeight + 10);
    for (const b of bits) {
      b.vy += 620 * passed;
      b.vx *= 1 - 1.8 * passed;
      b.vy *= 1 - 1.5 * passed;
      b.x += b.vx * passed;
      b.y += b.vy * passed;
      pen.globalAlpha = Math.min(1, (1 - b.age / b.life) * 2);
      pen.drawImage(picture, b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    }
    if (bits.length) requestAnimationFrame(draw);
    else canvas.hidden = true;
  };
  return {
    shed(x, y, amount, push) {
      owed += amount / 9;
      while (owed >= 1) {
        owed--;
        if (bits.length > 260) continue;
        bits.push({ x: x + Math.random() * 6 - 3, y: y - Math.random() * 7, vx: Math.max(-160, Math.min(160, push.x * 5)) * Math.random() + Math.random() * 50 - 25, vy: -Math.random() * 70, size: 3 + Math.random() ** 2 * 8, age: 0, life: 0.6 + Math.random() * 0.8 });
      }
      if (!canvas.hidden || !bits.length) return;
      const sharp = Math.min(devicePixelRatio, innerWidth > 1000 ? 1 : 2);
      canvas.width = Math.round(innerWidth * sharp);
      canvas.height = Math.round(innerHeight * sharp);
      pen.setTransform(sharp, 0, 0, sharp, 0, 0);
      canvas.hidden = false;
      last = performance.now();
      requestAnimationFrame(draw);
    },
  };
}

if (NEW_YEAR) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL(`../newyear.css${new URL(import.meta.url).search}`, import.meta.url); // та же ?v=, что у модуля
  style.onload = () => {
    snow();
    garland();
    sweeping();
  };
  document.head.append(style);
}
