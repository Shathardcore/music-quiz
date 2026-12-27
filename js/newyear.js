// Новогоднее оформление. Живёт отдельно от игры: ничего из неё не вызывает, и игра о нём не знает.
// Выключается в js/config.js (NEW_YEAR). Здесь снегопад и гирлянда с верёвочкой, которой её гасят, живой снег на панелях в js/newyear-drifts.js, колпак в newyear.css.
import { NEW_YEAR } from './config.js';

const BULB = 'M0 3C4 6 4.500 9 3.600 12Q2.400 15.500 0 17Q-2.400 15.500-3.600 12C-4.500 9-4 6 0 3';
const COLORS = ['#ffd45e', '#ff7a5c', '#b5e36a', '#8fd0ea'];

/** Слой позади игры: не ловит нажатия и не виден программам чтения с экрана. */
function layer(tag, name) {
  const node = document.createElement(tag);
  node.className = name;
  node.setAttribute('aria-hidden', 'true');
  document.documentElement.append(node); // после body, чтобы лечь поверх его зернистого фона
  return node;
}

/** Верёвочка с деревянной ручкой: потянул или нажал, гирлянда гаснет или зажигается. Выбор запоминается. */
function cord(box) {
  const NAMES = { ru: 'Гирлянда', uk: 'Гірлянда', en: 'Garland' };
  const PULL = 24; // на сколько точек вытянуть, чтобы щёлкнуло
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ny-cord';
  button.innerHTML = `<svg aria-hidden="true"><path stroke="#0c120a" stroke-opacity=".45" stroke-width="3.500"/><path stroke="#d9c48c" stroke-width="2"/><path stroke="#8d7440" stroke-width="2" stroke-dasharray="1.500 3"/>
    <g><path d="M-2.500-3H2.500L3 0C6.500 3 7 9 5.500 13C4.500 16-4.500 16-5.500 13C-7 9-6.500 3-3 0Z" fill="#b3392f"/><path d="M2.700 0C6 3.500 6.500 9 5.200 13C4.600 14.800 2 15.300-.500 15.300C3.500 12 4.200 5 2.700 0Z" fill="#6f1a22"/><path d="M-3.400 3C-5.200 6-5 10-3.800 12.500" fill="none" stroke="#ff9d84" stroke-width="1.600" stroke-linecap="round"/><path d="M-5.800 8.500Q0 11 5.800 8.500" fill="none" stroke="#e9c768" stroke-width="1.600"/></g></svg>`;
  const lines = button.querySelectorAll('svg > path');
  const knob = button.querySelector('g');
  document.documentElement.append(button);

  let length = 60;
  let size = 1; // во сколько раз крупнее ручка
  let top = 0;
  let x = 0, y = 0, vx = 0, vy = 0; // насколько ручка отведена от покоя и её скорость
  let grip; // { x, y, done } пока верёвочку держат
  let frame, last;

  const lit = () => !box.classList.contains('ny-dark');
  const name = () => {
    button.setAttribute('aria-label', NAMES[document.documentElement.lang] ?? NAMES.en);
    button.setAttribute('aria-pressed', String(lit()));
  };
  const draw = () => {
    const middle = button.clientWidth / 2;
    const end = top + length + y;
    const slack = Math.max(0, -y) * 0.8; // отпущенная верёвочка подскакивает и на миг провисает
    for (const line of lines) line.setAttribute('d', `M${middle} ${top}Q${middle + x * 0.25 + slack} ${(top + end) / 2} ${middle + x} ${end}`);
    knob.setAttribute('transform', `translate(${middle + x} ${end}) rotate(${(-x / length) * 57}) scale(${size})`);
  };
  const swing = (now) => {
    const passed = Math.min(0.03, (now - (last ?? now)) / 1000);
    last = now;
    if (!grip) {
      vx += (-90 * x - 2.4 * vx) * passed;
      vy += (-420 * y - 13 * vy) * passed;
      x += vx * passed;
      y += vy * passed;
    }
    const still = !grip && Math.abs(x) + Math.abs(y) < 0.15 && Math.abs(vx) + Math.abs(vy) < 2;
    if (still || (calm.matches && !grip)) x = y = vx = vy = 0;
    draw();
    frame = still || grip || calm.matches ? undefined : requestAnimationFrame(swing);
  };
  const move = () => {
    if (frame) return;
    last = undefined;
    frame = requestAnimationFrame(swing);
  };
  const toggle = () => {
    box.classList.toggle('ny-dark');
    try { localStorage.setItem('garland', lit() ? 'on' : 'off'); } catch { /* без памяти просто не запомнится */ }
    name();
    if (!calm.matches) box.firstElementChild?.animate([{ transform: 'none' }, { transform: 'translateY(3px)' }, { transform: 'translateY(-1px)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  };
  const tug = () => {
    toggle();
    vy = 330;
    vx += 25;
    move();
  };

  button.addEventListener('mousedown', (e) => e.preventDefault()); // фокус остаётся в игре, пробел и Enter достаются ей
  button.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    button.setPointerCapture(e.pointerId);
    grip = { x: e.clientX - x, y: e.clientY - y, done: false, moved: false };
  });
  button.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const far = Math.max(-6, e.clientY - grip.y);
    x = Math.max(-26, Math.min(26, (e.clientX - grip.x) * 0.6));
    y = far < PULL ? far : PULL + 26 * (1 - Math.exp(-(far - PULL) / 40)); // дальше тянется всё туже
    if (Math.hypot(e.clientX - grip.x, far) > 5) grip.moved = true;
    if (!grip.done && far >= PULL) {
      grip.done = true;
      toggle();
    }
    move();
  });
  button.addEventListener('pointerup', () => {
    if (!grip) return;
    const { moved } = grip;
    grip = undefined;
    if (moved) move();
    else tug();
  });
  button.addEventListener('lostpointercapture', () => {
    if (!grip) return;
    grip = undefined;
    move();
  });
  button.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || grip) return;
    vx += Math.max(-60, Math.min(60, (e.movementX || 1) * 8)); // мышка задела, качнулась
    move();
  });
  button.addEventListener('click', (e) => { if (!e.detail) tug(); }); // с клавиатуры и из программ чтения с экрана
  button.addEventListener('focus', name);
  try { box.classList.toggle('ny-dark', localStorage.getItem('garland') === 'off'); } catch { /* память закрыта, гирлянда горит */ }
  name();

  return (at, high) => {
    const wide = innerWidth > 1180; // уже этого поля узкие: верёвочка короче и у самого края, чтобы не лечь на кнопки
    length = wide ? 64 : 30;
    size = wide ? 1.3 : 0.95;
    top = high;
    button.style.left = `${(wide ? at : Math.max(at, innerWidth - 9)) - button.clientWidth / 2}px`;
    draw();
  };
}

function garland() {
  const box = layer('div', 'ny-garland');
  const hang = cord(box);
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
        if (n === count * bulbs - 1) { // вместо последней лампочки висит верёвочка
          hang(x * scale, y * scale);
          continue;
        }
        const tilt = (at - 0.5) * 40;
        lamps += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})" fill="${COLORS[n % 4]}" style="--at:${(1 - x / width).toFixed(2)}"><g class="ny-glow"><g class="ny-light" style="--turn:${n % 4}"><circle cy="9" r="15" opacity=".12"/><circle cy="9" r="9.500" opacity=".22"/></g></g><path d="${BULB}"/><path class="ny-off" d="${BULB}" fill="#131b10"/><path d="M-1.300 7.500Q-2.200 10-1.200 12.500" fill="none" stroke="#fff" stroke-opacity=".7" stroke-linecap="round"/><rect x="-2.300" y="-1" width="4.600" height="5" rx="1" fill="#1a2414"/></g>`;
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
