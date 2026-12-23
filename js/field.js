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

function castle(color, towers, hit) {
  // Первой рушится правая башня, последней средняя.
  const parts = [[2, 0, 6, 19, 42, true], [1, -25, 15, 17, 30, false], [0, 25, 15, 17, 30, false]];
  const alive = [1, 2, 3].map((n) => towers >= n); // средняя, левая, правая
  return `<ellipse cx="5" cy="22" rx="42" ry="12" fill="#0b1209" opacity=".32"/>
    ${parts.map(([, x, foot, w, h, flag], i) => (alive[i] ? tower(x, foot, w, h, color, flag) : `<g${hit && i === towers ? ' class="crash"' : ''}>${stump(x, foot, w)}</g>`)).join('')}
    <path d="M-34 24V8h7v4h7V8h7v4h7V8h12v4h7V8h7v4h7V8h7v16q-34 6-68 0z" fill="url(#fstone)" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
    <g stroke="#7d7148" stroke-opacity=".5" stroke-width="1.200" stroke-linecap="round"><path d="M-29 18h9M20 19h9M-24 23h6M22 14h7"/></g>`;
}

/** Взятый замок: груда камней под флагом нового хозяина. */
const ruin = (color) => `<ellipse cx="4" cy="17" rx="34" ry="10" fill="#0b1209" opacity=".3"/><g transform="translate(0 4)">${stump(-19, 10, 17)}${stump(17, 11, 18)}${stump(-1, 15, 16)}</g>${banner(color, 3, 2, 1.200)}`;

/** Флажок на захваченной клетке: она стоит дороже своей. */
const banner = (color, x = 0, y = 12, size = 1) => `<g transform="translate(${x} ${y}) scale(${size})"><ellipse cx="4" cy="1" rx="11" ry="3.500" fill="#0b1209" opacity=".35"/><path d="M0 0V-32" stroke="${INK}" stroke-width="4.500" stroke-linecap="round"/><path d="M0 0V-32" stroke="#e9c85c" stroke-width="2" stroke-linecap="round"/><path d="M1.500-32q8-4 13 0t12-1l-5 7.500 5 7.500q-7 3-12 0t-13 1z" fill="url(#fr${color})" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/><circle cy="-33" r="3" fill="url(#fbrass)" stroke="${INK}" stroke-width="1.200"/></g>`;

const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Фишка игрока: его лицо в латунном ободке. */
function token(p, size = 1) {
  const letter = `<text y="7" text-anchor="middle" font-family="Old Standard, Georgia, serif" font-weight="700" font-size="20" fill="${INK}">${escape([...p.name][0]?.toUpperCase() ?? '?')}</text>`;
  const inside = typeof p.avatar === 'number' ? `<svg x="-17" y="-17" width="34" height="34" viewBox="0 0 64 64">${catSvg(p.avatar).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`
    : letter + (p.avatar ? `<image href="${escape(p.avatar)}" x="-17" y="-17" width="34" height="34" preserveAspectRatio="xMidYMid slice"/>` : '');
  return `<g transform="scale(${size})"><ellipse cx="3" cy="6" rx="21" ry="20" fill="#0b1209" opacity=".4"/><circle r="21" fill="url(#fbrass)" stroke="${INK}" stroke-width="1.600"/><circle r="17" fill="${PAINT[p.color][0]}"/><g clip-path="url(#fround)">${inside}</g><circle r="17" fill="none" stroke="${INK}" stroke-width="1.400"/><path d="M-13-13A18.500 18.500 0 0 1 4-18.500" fill="none" stroke="#fffbe0" stroke-width="1.800" stroke-linecap="round"/></g>`;
}

const MARK = {
  won: '<circle r="10" fill="#a8cf62" stroke="#1a2414" stroke-width="1.600"/><path d="M-4.500 0l3 3.500 6-7" fill="none" stroke="#1a2414" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>',
  held: '<path d="M0-12L10-8V0C10 7 5 10.500 0 13-5 10.500-10 7-10 0V-8z" fill="url(#fbrass)" stroke="#1a2414" stroke-width="1.600" stroke-linejoin="round"/><path d="M0-8V9" stroke="#7a5d16" stroke-width="1.400"/>',
};

/** Нападение: дорожка от своей клетки и фишка у чужой. */
function raid({ by, from, to, castle: onCastle, won }, i, done, atCastle) {
  if (!by || !from) return '';
  const [x, y] = at(from);
  const [u, v] = at(to);
  const k = atCastle || onCastle ? 0.42 : 0.62; // замок не закрываем
  const [ex, ey] = [x + (u - x) * k, y + (v - y) * k];
  const [sx, sy] = [x + (u - x) * 0.12, y + (v - y) * 0.12];
  const line = `M${f(sx)} ${f(sy)}L${f(ex)} ${f(ey)}`;
  return `<g class="raid" style="--dx:${f(sx - ex)}px;--dy:${f(sy - ey)}px;--i:${i}"><path d="${line}" stroke="${INK}" stroke-width="10" stroke-linecap="round" opacity=".85"/><path d="${line}" stroke="#fff6cf" stroke-width="5" stroke-dasharray=".1 9" stroke-linecap="round"/>
    <g transform="translate(${f(ex)} ${f(ey)})"><g class="${done ? (won ? 'piece' : 'piece back') : 'piece'}">${token(by, 0.86)}${done ? `<g transform="translate(14 13)"><g class="mark">${MARK[won ? 'won' : 'held']}</g></g>` : ''}</g></g></g>`;
}

/** Поле целиком. label(cell, owner): подпись клетки для тех, кто играет с клавиатуры или читалкой. */
export function fieldSvg(field, players, { can, mine, label }) {
  const who = new Map(players.map((p) => [p.id, p]));
  const picking = new Set(can);
  const raids = [...field.raids, ...field.fights].map((r) => ({ ...r, by: who.get(r.by) }));
  const changed = new Set(field.fights.filter((x) => x.won).map((x) => x.to));
  const fallen = new Set(field.fights.filter((x) => x.fell).map((x) => x.to));
  const cells = field.cells.map((c) => ({ ...c, spot: at(c.key), p: who.get(c.owner) })).sort((a, b) => a.spot[1] - b.spot[1] || a.spot[0] - b.spot[0]);
  const color = (c) => c.p?.color ?? 'm';
  const tile = (c) => {
    const [x, y] = c.spot;
    const paint = c.p ? PAINT[c.p.color] : MOSS;
    const open = picking.has(c.key);
    return `<g class="tile${open ? ' can' : ''}${changed.has(c.key) ? ' new' : ''}" transform="translate(${f(x)} ${f(y)})" data-cell="${c.key}"${open ? ` role="button" tabindex="0" aria-label="${escape(label(c))}"` : ''}>
      <path d="${FACE}" transform="translate(3 13)" fill="#0b1209" opacity=".35"/><path d="${FACE}" transform="translate(0 8)" fill="${paint[3]}"/><path d="${FACE}" fill="url(#fp${color(c)})"/>${c.p?.shade ? `<path d="${FACE}" fill="${INK}" opacity="${SHADES[c.p.shade % SHADES.length]}"/>` : ''}<path d="${FACE}" fill="url(#fgrain)" opacity=".7"/>
      <path d="${FACE}" fill="none" stroke="url(#fedge)" stroke-width="2"/><path d="${RIM}" fill="none" stroke="url(#fpit)" stroke-width="1.600"/>${c.castle && c.owner === mine ? `<path d="${RIM}" fill="none" stroke="#fff6cf" stroke-width="4.500"/>` : ''}${open ? `<path class="glow" d="${hex(R - 5, 6)}"/>` : ''}</g>`;
  };
  const thing = (c) => {
    const [x, y] = c.spot;
    let art = '';
    if (c.castle) art = `<g transform="translate(0 3)">${castle(c.p.color, c.towers, changed.has(c.key))}<g transform="translate(0 17)">${token(c.p, 0.66)}</g></g>`;
    else if (c.ruin) art = ruin(c.p.color);
    else if (c.taken) art = banner(c.p.color, -8, 14);
    else if (!c.p) art = sprig(c.key);
    return art && `<g transform="translate(${f(x)} ${f(y)})"><g${fallen.has(c.key) ? ' class="crash"' : ''}>${art}</g></g>`;
  };
  const w = WIDE * (field.radius + 0.5) + 4;
  const h = R * (1.5 * field.radius + 1);
  const castles = new Set(field.cells.filter((c) => c.castle).map((c) => c.key));
  return `<svg viewBox="${f(-w)} ${f(-h - 20)} ${f(2 * w)} ${f(2 * h + 36)}">${DEFS}${cells.map(tile).join('')}<g class="things">${cells.map(thing).join('')}${raids.map((r, i) => raid(r, i, field.fights.length > 0, castles.has(r.to))).join('')}</g></svg>`;
}

/** Замок отдельно от поля: для кнопки режима и подсказок. */
export const castleSvg = (color, towers = 3) => `<svg viewBox="-46 -66 92 104" aria-hidden="true">${DEFS}${castle(color, towers)}</svg>`;
