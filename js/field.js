// Рисунок поля «Захвата»: клетки, замки, флажки и фишки игроков. Свет, как на всём сайте, слева сверху.
import { catSvg } from './cats.js';

const R = 50; // от середины клетки до угла
const WIDE = Math.sqrt(3) * R;
const INK = '#1a2414';
// Цвета игроков те же, что у кружков в style.css: лицо, свет, тень, бок
const PAINT = [
  ['#dcb93f', '#f3da7c', '#b08d22', '#6f5814'], ['#a3c96b', '#c9e59a', '#769b41', '#465f24'], ['#9cc4d1', '#c8e2ea', '#6d99a8', '#3d6170'], ['#e09aa3', '#f4c4c9', '#b56d77', '#743f48'],
  ['#dd8053', '#f3ab86', '#b05a30', '#6e3318'], ['#bfaadb', '#ddd0ef', '#917ab1', '#5a4875'], ['#6fb39b', '#a3d6c4', '#478a72', '#275546'], ['#e6e0cf', '#fbf8ee', '#b9b196', '#77705a'],
];
const SHADES = [0, 0.24, 0.12, 0.36]; // клетки товарищей по команде: один цвет, разный тон
const MOSS = ['#4f6b41', '#6b8a58', '#3a5230', '#1d2a18'];

const at = (key) => {
  const [q, r] = key.split(',').map(Number);
  return [WIDE * (q + r / 2), R * 1.5 * r];
};
const f = (n) => Number(n.toFixed(1));

/** Шестиугольник со скруглёнными углами. */
function hex(size, round = 7) {
  const p = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    return [size * Math.cos(a), size * Math.sin(a)];
  });
  const toward = ([x, y], [u, v]) => [x + ((u - x) * round) / size, y + ((v - y) * round) / size].map(f).join(' ');
  return `${p.map((c, i) => `${i ? 'L' : 'M'}${toward(c, p.at(i - 1))}Q${c.map(f).join(' ')} ${toward(c, p[(i + 1) % 6])}`).join('')}Z`;
}
const FACE = hex(R - 2.5);
const RIM = hex(R - 7, 6);

const face = (id, [mid, light, dark]) => `<radialGradient id="${id}" cx=".3" cy=".18" r="1"><stop stop-color="${light}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;
const across = (id, ...stops) => `<linearGradient id="${id}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

const DEFS = `<defs>
  ${PAINT.map((c, i) => face(`fp${i}`, c)).join('')}${face('fpm', MOSS)}
  ${across('fstone', [0, '#cfc393'], [0.22, '#fdf8e3'], [0.55, '#e2d7ab'], [1, '#93875a'])}
  ${across('fbrass', [0, '#8a6c1d'], [0.3, '#f7e08c'], [0.6, '#cfa63a'], [1, '#7a5d16'])}
  ${PAINT.map((c, i) => across(`fr${i}`, [0, c[2]], [0.3, c[1]], [0.6, c[0]], [1, c[3]])).join('')}
  <linearGradient id="fedge" x1=".1" y1="0" x2=".7" y2="1"><stop stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#0b1209" stop-opacity=".42"/></linearGradient>
  <linearGradient id="fpit" x1=".1" y1="0" x2=".7" y2="1"><stop stop-color="#0b1209" stop-opacity=".45"/><stop offset=".5" stop-color="#0b1209" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity=".4"/></linearGradient>
  <pattern id="fgrain" width="256" height="256" patternUnits="userSpaceOnUse"><image href="img/grain.webp" width="256" height="256"/></pattern>
  <clipPath id="fround"><circle r="17"/></clipPath>
</defs>`;

/** Кустики на ничьей земле: у каждой клетки свои, но всегда одни и те же. */
const LEAF = 'M0 0C-7-4-8-13 0-20 8-13 7-4 0 0z';
function sprig(key) {
  const n = [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
  const leaves = [-46, 0, 46].map((a) => `<g transform="rotate(${a + (n % 17) - 8})"><path d="${LEAF}" fill="#7d9c60"/><path d="${LEAF}" fill="url(#fedge)" opacity=".7"/><path d="M0-2V-15" stroke="#2f4526" stroke-width="1.200" stroke-linecap="round"/></g>`).join('');
  return `<g transform="translate(${(n % 21) - 10} ${(n % 13) + 4}) scale(${0.85 + (n % 5) / 14})" opacity=".85"><ellipse cx="3" cy="3" rx="17" ry="5" fill="#0b1209" opacity=".3"/>${leaves}</g>`;
}

const crown = (x, y, w) => `M${x} ${y}v-7h${f(w * 0.24)}v3.500h${f(w * 0.14)}v-3.500h${f(w * 0.24)}v3.500h${f(w * 0.14)}v-3.500h${f(w * 0.24)}v7z`;

/** Башня: каменный цилиндр, крыша цвета хозяина и латунный шар. */
function tower(x, foot, w, h, color, flag) {
  const l = x - w / 2;
  const top = foot - h;
  const seam = (y, a, b) => `<path d="M${f(l + w * a)} ${y}h${f(w * b)}" stroke="#7d7148" stroke-opacity=".55" stroke-width="1.200" stroke-linecap="round"/>`;
  return `<path d="M${l} ${foot}V${top}h${w}V${foot}q${-w / 2} 4 ${-w} 0z" fill="url(#fstone)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
    ${seam(top + h * 0.62, 0.12, 0.26)}${seam(top + h * 0.8, 0.5, 0.3)}${seam(top + h * 0.4, 0.62, 0.22)}
    <path d="M${x - 2.600} ${top + h * 0.5}v-6a2.600 2.600 0 0 1 5.200 0v6z" fill="${INK}"/>
    <path d="${crown(l - 2.500, top + 3, w + 5)}" fill="url(#fstone)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
    <path d="M${l + 1} ${top - 3}L${x} ${top - 22}L${l + w - 1} ${top - 3}q${-(w - 2) / 2} 4 ${-(w - 2)} 0z" fill="url(#fr${color})" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
    ${flag ? `<path d="M${x} ${top - 22}v-15" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M${x + 1} ${top - 37}q6-3 9 0t9-1l-4 5 4 5q-5 2-9 0t-9 1z" fill="url(#fr${color})" stroke="${INK}" stroke-width="1.400" stroke-linejoin="round"/>` : ''}
    <circle cx="${x}" cy="${top - 23}" r="2.600" fill="url(#fbrass)" stroke="${INK}" stroke-width="1.200"/>`;
}

/** Обломок башни. */
const stump = (x, foot, w) => `<path d="M${x - w / 2} ${foot}v-10l${w * 0.22} 4 ${w * 0.18}-8 ${w * 0.2} 7 ${w * 0.18}-3 ${w * 0.22} 5v5q${-w / 2} 4 ${-w} 0z" fill="url(#fstone)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
  <g fill="#cfc393" stroke="${INK}" stroke-width="1.200"><path d="M${x - w / 2 - 3} ${foot + 3}l3-5 5 2 0 4z"/><path d="M${x + w / 2 - 4} ${foot + 4}l2-5 6 1 1 4z"/></g>`;

function castle(color, towers) {
  // Первой рушится правая башня, последней средняя.
  const parts = [[2, 0, 6, 19, 42, true], [1, -25, 15, 17, 30, false], [0, 25, 15, 17, 30, false]];
  const alive = [1, 2, 3].map((n) => towers >= n); // средняя, левая, правая
  return `<ellipse cx="5" cy="22" rx="42" ry="12" fill="#0b1209" opacity=".32"/>
    ${parts.map(([, x, foot, w, h, flag], i) => (alive[i] ? tower(x, foot, w, h, color, flag) : stump(x, foot, w))).join('')}
    <path d="M-34 24V8h7v4h7V8h7v4h7V8h12v4h7V8h7v4h7V8h7v16q-34 6-68 0z" fill="url(#fstone)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
    <g stroke="#7d7148" stroke-opacity=".5" stroke-width="1.200" stroke-linecap="round"><path d="M-29 18h9M20 19h9M-24 23h6M22 14h7"/></g>`;
}

/** Взятый замок: груда камней под флагом нового хозяина. */
const ruin = (color) => `<ellipse cx="4" cy="17" rx="34" ry="10" fill="#0b1209" opacity=".3"/><g transform="translate(0 4)">${stump(-19, 10, 17)}${stump(17, 11, 18)}${stump(-1, 15, 16)}</g>${banner(color, 3, 2, 1.200)}`;

/** Флажок нового хозяина над взятым замком. */
const banner = (color, x = 0, y = 12, size = 1) => `<g transform="translate(${x} ${y}) scale(${size})"><ellipse cx="4" cy="1" rx="11" ry="3.500" fill="#0b1209" opacity=".35"/><path d="M0 0V-32" stroke="${INK}" stroke-width="4.500" stroke-linecap="round"/><path d="M0 0V-32" stroke="#e9c85c" stroke-width="2" stroke-linecap="round"/><path d="M1.500-32q8-4 13 0t12-1l-5 7.500 5 7.500q-7 3-12 0t-13 1z" fill="url(#fr${color})" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/><circle cy="-33" r="3" fill="url(#fbrass)" stroke="${INK}" stroke-width="1.200"/></g>`;

const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Фишка игрока: его лицо в латунном ободке. */
function token(p, size = 1) {
  const letter = `<text y="7" text-anchor="middle" font-family="Bitter, Georgia, serif" font-weight="700" font-size="20" fill="${INK}">${escape([...p.name][0]?.toUpperCase() ?? '?')}</text>`;
  const inside = typeof p.avatar === 'number' ? `<svg x="-17" y="-17" width="34" height="34" viewBox="0 0 64 64">${catSvg(p.avatar).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`
    : letter + (p.avatar ? `<image href="${escape(p.avatar)}" x="-17" y="-17" width="34" height="34" preserveAspectRatio="xMidYMid slice"/>` : '');
  return `<g transform="scale(${size})"><ellipse cx="3" cy="6" rx="21" ry="20" fill="#0b1209" opacity=".4"/><circle r="21" fill="url(#fbrass)" stroke="${INK}" stroke-width="1.600"/><circle r="17" fill="${PAINT[p.color][0]}"/><g clip-path="url(#fround)">${inside}</g><circle r="17" fill="none" stroke="${INK}" stroke-width="1.400"/><path d="M-13-13A18.500 18.500 0 0 1 4-18.500" fill="none" stroke="#fffbe0" stroke-width="1.800" stroke-linecap="round"/></g>`;
}

/** Особые клетки: золотая пластинка, усилитель и мастерская. */
const POINT = {
  record: `<ellipse cx="4" cy="8" rx="31" ry="28" fill="#0b1209" opacity=".32"/><circle r="29" fill="url(#fbrass)" stroke="${INK}" stroke-width="2"/><g fill="none" stroke="#7a5d16" stroke-opacity=".55" stroke-width="1.300"><circle r="24.500"/><circle r="20.500"/><circle r="16.500"/></g><path d="M-22-10A24 24 0 0 1-8-22.500L-3-9A10 10 0 0 0-9-4z" fill="#fffbe0" opacity=".6"/><path d="M22 10A24 24 0 0 1 8 22.500L3 9A10 10 0 0 0 9 4z" fill="#fffbe0" opacity=".35"/><circle r="11" fill="#a2384b" stroke="${INK}" stroke-width="1.600"/><circle r="2.800" fill="${INK}"/>`,
  amp: `<ellipse cx="4" cy="24" rx="32" ry="8" fill="#0b1209" opacity=".32"/><path d="M-10-24q10-9 20 0" fill="none" stroke="${INK}" stroke-width="5.500" stroke-linecap="round"/><path d="M-10-24q10-9 20 0" fill="none" stroke="#e9c85c" stroke-width="2.500" stroke-linecap="round"/><rect x="-27" y="-24" width="54" height="48" rx="6" fill="#5b3a22" stroke="${INK}" stroke-width="2"/><path d="M-24-20q2-2 5-2h36" fill="none" stroke="#c08f5f" stroke-width="2" stroke-linecap="round"/><rect x="-22" y="-19" width="44" height="9" rx="2.500" fill="url(#fbrass)" stroke="${INK}" stroke-width="1.300"/><g fill="${INK}"><circle cx="-15" cy="-14.500" r="2.400"/><circle cx="-7" cy="-14.500" r="2.400"/><circle cx="1" cy="-14.500" r="2.400"/></g><circle cx="15" cy="-14.500" r="2.400" fill="#d6455d" stroke="${INK}"/><rect x="-22" y="-7" width="44" height="27" rx="3" fill="url(#fstone)" stroke="${INK}" stroke-width="1.300"/><circle cy="6.500" r="11.500" fill="#2a3322" stroke="${INK}" stroke-width="1.300"/><circle cy="6.500" r="7.500" fill="none" stroke="#7d9c60" stroke-width="1.300"/><circle cy="6.500" r="3.500" fill="#a8cf62"/>`,
  shop: `<ellipse cx="3" cy="23" rx="31" ry="8" fill="#0b1209" opacity=".32"/><path d="M-13 23l5-11h16l5 11q-13 4-26 0z" fill="#6f7a78" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-30-2q10 0 13-5h39v9q-9 1-12 10H-9Q-12 3-30-2z" fill="#a9b6b2" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-15-4.500h34" stroke="#eef4ef" stroke-width="2" stroke-linecap="round"/><g transform="rotate(34 8 -14)"><path d="M5.500-13h5v30q-2.500 2-5 0z" fill="#8a5a33" stroke="${INK}" stroke-width="1.600"/><path d="M-7-25h27l4 6-4 6H-7z" fill="url(#fbrass)" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></g>`,
};

const FRAME = `<path d="${FACE}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="${FACE}" fill="none" stroke="#fff6cf" stroke-width="5" stroke-linejoin="round"/>`;
const SHIELD = '<path d="M0-20L17-13V0C17 12 9 18 0 22-9 18-17 12-17 0V-13z" fill="url(#fbrass)" stroke="#1a2414" stroke-width="2" stroke-linejoin="round"/><path d="M0-14V16M-11-2H11" stroke="#7a5d16" stroke-width="2"/>';

/** Нападение: фишка игрока на границе и стрелка в чужую клетку. Стоит на месте, пока бой не решён. */
function arrow({ by, from, to, side }) {
  const [x, y] = at(from);
  const [u, v] = at(to);
  const turn = (Math.atan2(v - y, u - x) * 180) / Math.PI;
  const shift = 11 * side; // встречные нападения не перекрывают друг друга
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)}) translate(0 ${shift})"><g class="move"><path d="M36-6H56V-15L76 0 56 15V6H36z" fill="${PAINT[by.color][1]}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><g transform="translate(31 0) rotate(${f(-turn)})">${token(by, 0.74)}</g></g></g>`;
}

/** Счёт боя на клетке: слева нападающий, справа хозяин. */
function score({ to, won, castle: onCastle, score: [mine, theirs] }) {
  const [x, y] = at(to);
  const half = (n, dx, best) => `<text x="${dx}" y="6.500" text-anchor="middle" font-family="PT Sans, sans-serif" font-weight="700" font-size="18" fill="${best ? INK : '#7c7450'}">${n}</text>`;
  return `<g transform="translate(${f(x)} ${f(y + (onCastle ? -8 : 25))})"><g class="move"><rect x="-42" y="-14" width="84" height="28" rx="8" fill="#f1e9c6" stroke="${INK}" stroke-width="2.400"/><path d="${won ? 'M-39-11H0V11H-39z' : 'M0-11H39V11H0z'}" fill="#a8cf62"/>${half(mine, -20, won)}${half(theirs, 20, !won)}<path d="M0-13V13" stroke="${INK}" stroke-width="1.600"/></g></g>`;
}

const SCISSORS = `<g fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"><path d="M-10-9L7 6M-10 9L7-6" stroke-width="3.500"/><circle cx="11" cy="8.500" r="4"/><circle cx="11" cy="-8.500" r="4"/></g>`;

/** Сколько клеток отрежет захват. */
const cutBadge = (key, n) => `<g transform="translate(${at(key).map((v, i) => f(v + 24 * i)).join(' ')})"><g class="move"><rect x="-29" y="-13" width="58" height="26" rx="13" fill="#f1e9c6" stroke="${INK}" stroke-width="2.200"/><g transform="translate(-10 0) scale(.72)">${SCISSORS}</g><text x="14" y="6.500" text-anchor="middle" font-family="PT Sans, sans-serif" font-weight="700" font-size="18" fill="${INK}">${n}</text></g></g>`;

/** Граница группы клеток. */
function outline(keys) {
  const inside = new Set(keys);
  return keys.map((key) => {
    const [q, r] = key.split(',').map(Number);
    const [x, y] = at(key);
    return [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([dq, dr], i) => {
      if (inside.has(`${q + dq},${r + dr}`)) return '';
      const end = (turn) => `${f(x + (R - 1) * Math.cos((Math.PI / 3) * i + turn))} ${f(y + (R - 1) * Math.sin((Math.PI / 3) * i + turn))}`;
      return `M${end(-Math.PI / 6)}L${end(Math.PI / 6)}`;
    }).join('');
  }).join('');
}
const cutLine = (keys) => `<path d="${outline(keys)}" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="${outline(keys)}" fill="none" stroke="#fff6cf" stroke-width="5" stroke-linecap="round" stroke-dasharray="11 9"/>`;

/** Что дала особая клетка или задание: всплывает после боёв. */
function gain({ kind, to, n }) {
  const [x, y] = at(to);
  const art = { record: POINT.record, shop: POINT.shop, goal: `<path d="M0-26L8-9 26-7 12 5 16 23 0 14-16 23-12 5-26-7-8-9z" fill="url(#fbrass)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` }[kind];
  return `<g transform="translate(${f(x)} ${f(y - 14)})"><g class="move"><rect x="-37" y="-17" width="74" height="34" rx="17" fill="#f1e9c6" stroke="${INK}" stroke-width="2.400"/><g transform="translate(-17 0) scale(.46)">${art}</g><text x="14" y="7" text-anchor="middle" font-family="PT Sans, sans-serif" font-weight="700" font-size="20" fill="${INK}">+${n ?? 1}</text></g></g>`;
}

export const FIGHT_START = 700; // с такой задержкой начинается первый бой
const CUT_FLOOD = 700; // сколько видна граница отрезанных земель до смены цвета
const CUT_TIME = 1800; // и сколько всё отрезание вместе
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const build = (html) => {
  const box = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  box.innerHTML = html;
  return box;
};
const play = (node, frames, options) => (calm() ? null : (node.querySelector('.move') ?? node).animate(frames, { duration: 350, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards', ...options }));

/** Живое поле: перерисовывает только то, что изменилось, поэтому движение не начинается заново при каждом сообщении. */
export function createField() {
  const box = document.createElement('div');
  box.className = 'fieldbox';
  let layers; // {имя слоя: Map(ключ → {html, node})}
  let shown = new Map(); // клетки, как их видно сейчас
  let shape; // какие клетки на поле: по ним подобран размер рисунка
  let timers = [];
  let battle = null; // ход, бои которого уже показаны

  function layer(name, items, { added, changed } = {}) {
    const { node: root, parts } = layers[name];
    const keys = new Set(items.map(([key]) => key));
    for (const [key, part] of parts) {
      if (keys.has(key)) continue;
      part.node.remove();
      parts.delete(key);
    }
    for (const [key, html] of items) {
      const old = parts.get(key);
      if (old?.html === html) continue;
      const node = build(html);
      parts.set(key, { html, node });
      if (old) {
        old.node.replaceWith(node);
        changed?.(key, node, old.node);
      } else {
        root.append(node);
        added?.(key, node);
      }
    }
  }

  const shapeOf = (field) => field.cells.map((c) => c.key).join(' ');
  function start(field) {
    shape = shapeOf(field);
    const spots = field.cells.map((c) => at(c.key));
    const range = (i, pad) => [Math.min(...spots.map((p) => p[i])) - pad, Math.max(...spots.map((p) => p[i])) + pad];
    const [left, right] = range(0, WIDE / 2 + 4);
    const [top, bottom] = range(1, R);
    box.innerHTML = `<svg viewBox="${f(left)} ${f(top - 20)} ${f(right - left)} ${f(bottom - top + 36)}">${DEFS}<g class="tiles"/><g class="over frames"/><g class="over things"/><g class="over raids"/><g class="over scores"/></svg>`;
    layers = Object.fromEntries(['tiles', 'frames', 'things', 'raids', 'scores'].map((name) => [name, { node: box.querySelector(`.${name}`), parts: new Map() }]));
    shown = new Map();
  }

  function paint(cells, players, { can = [], mine, label = () => '', chosen = null } = {}) {
    const who = new Map(players.map((p) => [p.id, p]));
    const picking = new Set(can);
    const before = shown;
    shown = new Map(cells.map((c) => [c.key, c]));
    const list = cells.map((c) => ({ ...c, spot: at(c.key), p: who.get(c.owner) })).sort((a, b) => a.spot[1] - b.spot[1] || a.spot[0] - b.spot[0]);
    const tile = (c) => {
      const [x, y] = c.spot;
      const colors = c.p ? PAINT[c.p.color] : MOSS;
      const open = picking.has(c.key);
      const dim = picking.size > 0 && !open && c.key !== chosen && c.owner !== mine;
      return `<g class="tile${open ? ' can' : ''}" transform="translate(${f(x)} ${f(y)})" data-cell="${c.key}"${open ? ` role="button" tabindex="0" aria-label="${escape(label(c))}"` : ''}>
      <path d="${FACE}" transform="translate(3 13)" fill="#0b1209" opacity=".35"/><path d="${FACE}" transform="translate(0 8)" fill="${colors[3]}"/><g class="move"><path d="${FACE}" fill="url(#fp${c.p?.color ?? 'm'})"/>${c.p?.shade ? `<path d="${FACE}" fill="${INK}" opacity="${SHADES[c.p.shade % SHADES.length]}"/>` : ''}<path d="${FACE}" fill="url(#fgrain)" opacity=".7"/>
      <path d="${FACE}" fill="none" stroke="url(#fedge)" stroke-width="2"/><path d="${RIM}" fill="none" stroke="url(#fpit)" stroke-width="1.600"/></g>${c.castle && c.owner === mine ? `<path d="${RIM}" fill="none" stroke="#fff6cf" stroke-width="4.500"/>` : ''}${dim ? `<path d="${FACE}" fill="#0b1209" opacity=".45"/>` : ''}${open ? `<path class="glow" d="${FACE}"/>` : ''}</g>`;
    };
    const thing = (c) => {
      const [x, y] = c.spot;
      let art = '';
      if (c.castle) art = `<g transform="translate(0 3)">${castle(c.p.color, c.towers)}<g transform="translate(0 17)">${token(c.p, 0.66)}</g></g>`;
      else if (c.ruin) art = ruin(c.p.color);
      else if (c.point) art = `<g transform="translate(0 -2)">${POINT[c.point]}</g>`;
      else if (!c.p) art = sprig(c.key);
      return `<g transform="translate(${f(x)} ${f(y)})"><g class="move">${art}</g></g>`;
    };
    // Новый цвет растекается по клетке поверх прежнего.
    layer('tiles', list.map((c) => [c.key, tile(c)]), { changed: (key, node, old) => {
      if (!before.size || before.get(key)?.owner === shown.get(key).owner) return;
      const last = old.querySelector('.move');
      node.firstChild.insertBefore(last, node.querySelector('.move'));
      last.removeAttribute('class');
      const spread = play(node, [{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 500 });
      if (spread) spread.onfinish = () => last.remove();
      else last.remove();
    } });
    layer('things', list.map((c) => [c.key, thing(c)]), { changed: (key, node) => {
      const [was, now] = [before.get(key), shown.get(key)];
      if (was?.towers && was.towers !== now.towers) play(node, [0, -4, 4, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 500 });
    } });
  }

  /** Рамка вокруг клетки, на которую сейчас смотрим, и граница того, что будет отрезано. */
  const spot = (key, cut = []) => layer('frames', [...(cut.length ? [[`cut:${cut.join(' ')}`, cutLine(cut)]] : []), ...(key ? [[key, `<g transform="translate(${at(key).map(f).join(' ')})">${FRAME}</g>`]] : [])]);
  let aiming = {}; // выбор цели: что уже выбрано и что отрежет каждая клетка
  const preview = (key) => spot(aiming.chosen, aiming.slices?.[key] ?? aiming.slices?.[aiming.chosen]);
  box.addEventListener('pointerover', (e) => aiming.slices && preview(e.target.closest?.('.tile.can')?.dataset.cell));
  box.addEventListener('pointerleave', () => aiming.slices && preview());

  /** Взятое в этом разделе: лицо хозяина на клетке. */
  const showClaims = (keys, players) => layer('scores', keys.map((key) => {
    const p = players.find((x) => x.id === shown.get(key)?.owner);
    return [key, `<g transform="translate(${at(key).map(f).join(' ')})"><g class="move">${p ? token(p, 0.8) : ''}</g></g>`];
  }), { added: (key, node) => play(node, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }]) });

  const raidKey = (r) => `${r.by.id}:${r.to}`;
  function showRaids(list, players) {
    const who = new Map(players.map((p) => [p.id, p]));
    const seen = {};
    const raids = list.map((r) => {
      const n = (seen[`${r.from}>${r.to}`] = (seen[`${r.from}>${r.to}`] ?? 0) + 1);
      return { ...r, by: who.get(r.by), side: n % 2 ? 1 : -1 };
    }).filter((r) => r.by && r.from);
    layer('raids', raids.map((r) => [raidKey(r), arrow(r)]), { added: (key, node) => play(node, [{ transform: 'translateX(-22px)', opacity: 0 }, { transform: 'none', opacity: 1 }]) });
  }

  /** Бои идут по одному: счёт, потом исход на самой клетке. */
  function showFights(field, players, options) {
    const lost = new Map(field.cuts.flatMap((c) => c.keys.map((key) => [key, c.owner])));
    const after = new Map(field.cells.map((c) => [c.key, { ...c, owner: lost.get(c.key) ?? c.owner }])); // до отрезания
    let cells = new Map(shown);
    showRaids(field.fights, players);
    paint([...cells.values()], players, options);
    const later = (ms, then) => timers.push(setTimeout(then, ms));
    const scores = new Map();
    field.fights.forEach((x, i) => {
      const begin = FIGHT_START + i * field.step;
      const raid = () => layers.raids.parts.get(`${x.by}:${x.to}`)?.node;
      later(begin, () => {
        box.classList.add('busy'); // остальные стрелки приглушены
        for (const { node } of layers.raids.parts.values()) node.classList.remove('now');
        raid()?.classList.add('now');
        spot(x.to);
        scores.set(x.to, score(x));
        layer('scores', [...scores], { added: (key, node) => play(node, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 250 }), changed: (key, node) => play(node, [{ transform: 'scale(.6)' }, { transform: 'none' }], { duration: 250 }) });
      });
      later(begin + field.step * 0.45, () => {
        const was = cells.get(x.to);
        const next = new Map(cells);
        if (x.fell) for (const [key, c] of cells) if (c.owner === x.owner) next.set(key, after.get(key));
        if (x.won && !x.fell) next.set(x.to, x.castle ? { ...was, towers: Math.max(after.get(x.to).towers ?? 1, was.towers - 1) } : after.get(x.to));
        cells = next;
        paint([...cells.values()], players, options);
        const node = raid();
        if (x.won) node?.classList.add('gone');
        else if (node) {
          node.classList.add('lost');
          const [gx, gy] = at(x.to);
          const guard = build(`<g transform="translate(${f(gx)} ${f(gy - (x.castle ? 40 : 8))})"><g class="move">${SHIELD}</g></g>`);
          guard.dataset.guard = '';
          layers.raids.node.append(guard);
          layers.raids.parts.set(`guard:${x.by}`, { html: '', node: guard });
          play(guard, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }]);
        }
      });
    });
    const fought = FIGHT_START + field.fights.length * field.step;
    later(fought, () => {
      box.classList.remove('busy');
      layer('scores', []);
      spot(null, field.cuts.flatMap((c) => c.keys));
    });
    if (field.cuts.length) showCuts(field, players, options, fought, later);
    later(fought + (field.cuts.length ? CUT_TIME : 0), () => {
      spot(null);
      paint(field.cells, players, options);
      if (!field.gains.length) return;
      const height = {}; // две награды на одной клетке стоят друг над другом
      layer('scores', field.gains.filter((g) => g.to).map((g, i) => {
        const up = (height[g.to] = (height[g.to] ?? -1) + 1);
        return [`gain:${i}`, `<g transform="translate(0 ${-36 * up})">${gain(g)}</g>`];
      }), { added: (key, node) => play(node, [{ transform: 'translateY(18px) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }]) });
    });
  }

  /** Отрезанные земли: граница рвётся, потом новый цвет расходится от захваченной клетки. */
  function showCuts(field, players, options, begin, later) {
    const steps = ([q, r], [u, v]) => Math.max(Math.abs(q - u), Math.abs(r - v), Math.abs(q + r - u - v));
    const far = new Map(field.cuts.flatMap((c) => c.keys.map((key) => [key, steps(key.split(',').map(Number), c.from.split(',').map(Number))])));
    const last = Math.max(...far.values());
    const final = new Map(field.cells.map((c) => [c.key, c]));
    later(begin, () => {
      for (const key of far.keys()) for (const name of ['tiles', 'things']) {
        const part = layers[name].parts.get(key);
        if (part) play(part.node, [0, -3, 3, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 450 });
      }
    });
    for (let ring = 1; ring <= last; ring++) {
      later(begin + CUT_FLOOD + (ring - 1) * Math.min(160, 600 / last), () => {
        const before = [...shown.values()];
        paint(before.map((c) => (far.get(c.key) <= ring ? { ...c, owner: final.get(c.key).owner } : c)), players, options);
      });
    }
  }

  return {
    node: box,
    draw(field, players, options = {}) {
      if (shape !== shapeOf(field)) start(field);
      const now = field.fights.length ? field.turn.n : null;
      if (now !== null && now === battle) return; // бои этого хода уже идут
      timers.forEach(clearTimeout);
      timers = [];
      battle = now;
      aiming = {};
      if (now !== null && shown.size) {
        showFights(field, players, options);
        return;
      }
      box.classList.remove('busy');
      paint(field.cells, players, options);
      const slices = Object.entries(field.slices);
      if (slices.length) aiming = { chosen: options.chosen, slices: field.slices };
      spot(options.chosen, field.slices[options.chosen]);
      if (slices.length) layer('scores', slices.map(([key, keys]) => [`cut:${key}`, cutBadge(key, keys.length)]));
      else showClaims(field.share?.claimed ?? [], players);
      showRaids(field.raids, players);
      // Пока игрок выбирает, чужие стрелки не отвлекают, а на дополнительном треке видны только нерешённые бои.
      const over = new Set(field.duels.filter((x) => x.won !== null).map((x) => `${x.by}:${x.to}`));
      for (const [key, { node }] of layers.raids.parts) node.classList.toggle('away', over.has(key) || (Boolean(options.faint) && !key.startsWith(`${options.mine}:`)));
    },
  };
}

/** Замок отдельно от поля: для кнопки режима и подсказок. */
export const castleSvg = (color, towers = 3) => `<svg viewBox="-46 -66 92 104" aria-hidden="true">${DEFS}${castle(color, towers)}</svg>`;
export const pointSvg = (kind) => `<svg viewBox="-36 -36 72 72" aria-hidden="true">${DEFS}${POINT[kind]}</svg>`;
export const scissorsSvg = `<svg viewBox="-18 -18 36 36" aria-hidden="true">${SCISSORS.replaceAll(INK, '#fdf8e3')}</svg>`;
