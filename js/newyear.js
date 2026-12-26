// Новогоднее оформление. Живёт отдельно от игры: ничего из неё не вызывает, и игра о нём не знает.
// Выключается в js/config.js (NEW_YEAR). Здесь снегопад и гирлянда, живой снег на панелях в js/newyear-drifts.js, колпак в newyear.css.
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

if (NEW_YEAR) {
  const { drifting } = await import('./newyear-drifts.js');
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL(`../newyear.css${new URL(import.meta.url).search}`, import.meta.url); // та же ?v=, что у модуля
  style.onload = () => {
    snow();
    garland();
    drifting(layer, flake);
  };
  document.head.append(style);
}
