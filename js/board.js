// Правила режима «Захват»: поле из шестиугольников, раздел земли, война и замки. Без сети, времени и музыки.

export const TOWERS = 3;
const SHARES = 2; // за столько мини-раундов раздаётся вся свободная земля
const WARS = { 2: 10, 3: 7, 4: 6, 5: 4, 6: 4, 7: 3, 8: 3 }; // чем больше игроков, тем длиннее мини-раунд
const VALUE = { land: 2, taken: 4, castle: 10, defence: 1 };
const MAX_RAIDS = 2; // столько нападений за ход выдерживает один игрок, а хозяин с помощниками на столько же больше за каждого

// Поле на двоих уже: без трёх клеток справа сверху и слева снизу. Замки в двух других углах.
const DUEL_CUT = ['1,-2', '2,-2', '2,-1', '-2,1', '-2,2', '-1,2'];

const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const parse = (key) => key.split(',').map(Number);
const near = (key) => {
  const [q, r] = parse(key);
  return DIRS.map(([dq, dr]) => `${q + dq},${r + dr}`);
};

const radiusFor = (players) => (players > 5 ? 3 : 2);
export const turnsFor = (players) => SHARES + WARS[players];

/** Крайние клетки по кругу, начиная с левого верхнего угла. */
function rim(radius) {
  const out = [];
  let [q, r] = [0, -radius];
  for (const [dq, dr] of DIRS) {
    for (let i = 0; i < radius; i++) {
      out.push(`${q},${r}`);
      q += dq;
      r += dr;
    }
  }
  return out;
}

export function createBoard(ids, teams = null) {
  const radius = radiusFor(ids.length);
  const cells = {};
  for (let r = -radius; r <= radius; r++) {
    for (let q = -radius; q <= radius; q++) if (Math.abs(q + r) <= radius) cells[`${q},${r}`] = { owner: null };
  }
  if (ids.length === 2) for (const key of DUEL_CUT) delete cells[key];
  const edge = rim(radius);
  ids.forEach((id, i) => {
    cells[edge[Math.round((i * edge.length) / ids.length)]] = { owner: id, castle: true, towers: TOWERS };
  });
  return {
    radius,
    cells,
    ids: [...ids],
    teams, // {id: номер команды} для командной игры; без неё каждый сам за себя
    lords: {}, // чей замок взяли: кому теперь помогает. В команде это уцелевший товарищ, пока такой есть
    fallen: [], // в каком порядке падали замки
    bonus: Object.fromEntries(ids.map((id) => [id, 0])),
    turn: 0,
    quota: {}, // раздел: сколько клеток ещё взять
    aims: {}, // война: на какую клетку нападает игрок
    fights: [], // чем кончились бои прошлого хода
  };
}

export const isSharing = (b) => b.turn <= SHARES;
export const warTurn = (b) => ({ n: b.turn - SHARES, of: turnsFor(b.ids.length) - SHARES });

/** Чьей землёй пользуется игрок: своей, а после падения замка землёй того, кому помогает. */
export function lordOf(b, id) {
  let lord = id;
  while (b.lords[lord]) lord = b.lords[lord];
  return lord;
}
const sideOf = (b, id) => (b.teams ? b.teams[lordOf(b, id)] : lordOf(b, id));
const teamSize = (b, id) => b.ids.filter((x) => b.teams?.[x] === b.teams?.[id]).length;
export const allies = (b, one, two) => sideOf(b, one) === sideOf(b, two);
export const oneSideLeft = (b) => new Set(b.ids.map((id) => sideOf(b, id))).size === 1;

const keysOf = (b, test) => Object.keys(b.cells).filter((k) => test(b.cells[k], k));
const freeCells = (b) => keysOf(b, (c) => c.owner === null);

// ---------- раздел ----------

/** Первый по сумме берёт на клетку больше остальных, последний на клетку меньше. */
export function shareOut(b, order) {
  let left = freeCells(b).length;
  // Вдвоём клеток мало: во втором разделе разница только в лишней клетке, иначе первый забрал бы почти всё.
  const even = order.length === 2 && b.turn === SHARES;
  const base = Math[even ? 'floor' : 'ceil'](left / (order.length * (SHARES - b.turn + 1)));
  b.quota = {};
  const sizes = b.ids.map((id) => teamSize(b, id));
  const pair = b.teams && new Set(Object.values(b.teams)).size === 2;
  order.forEach((id, i) => {
    const wanted = base + (even ? 0 : i === 0 ? 1 : i === order.length - 1 ? -1 : 0);
    // Двое против троих: у меньшей из двух команд меньше нападений, поэтому земли у каждого чуть больше.
    const extra = pair && teamSize(b, id) < Math.max(...sizes) ? 1 : 0;
    b.quota[id] = Math.min(left, wanted + extra);
    left -= b.quota[id];
  });
  // В последнем разделе ничего не остаётся ничьим.
  for (let i = 0; b.turn === SHARES && left > 0; i = (i + 1) % order.length, left--) b.quota[order[i]]++;
}

/** Свободные клетки рядом со своей землёй, а если их нет, любые свободные. */
export function claims(b, id) {
  if (!b.quota[id]) return [];
  const free = freeCells(b);
  const close = free.filter((k) => near(k).some((n) => b.cells[n]?.owner === id));
  return close.length ? close : free;
}

export function claim(b, id, key) {
  if (!claims(b, id).includes(key)) return false;
  b.cells[key].owner = id;
  b.quota[id]--;
  return true;
}

export const shared = (b) => Object.values(b.quota).every((n) => !n);

// ---------- война ----------

/** На замок могут напасть двое сразу, на обычную клетку один, на одного игрока MAX_RAIDS. */
export function targets(b, id) {
  const others = Object.entries(b.aims).filter(([who]) => who !== id).map(([, key]) => key);
  const reachable = keysOf(b, (c, k) => c.owner !== null && !allies(b, c.owner, id)
    && others.filter((o) => o === k).length < (c.towers ? MAX_RAIDS : 1)
    && near(k).some((n) => b.cells[n]?.owner && allies(b, b.cells[n].owner, id)));
  const raids = (owner) => others.filter((k) => b.cells[k].owner === owner).length;
  const force = (owner) => b.ids.filter((x) => lordOf(b, x) === owner).length;
  const open = reachable.filter((k) => raids(b.cells[k].owner) < MAX_RAIDS * force(b.cells[k].owner));
  return open.length ? open : reachable;
}

export function aim(b, id, key) {
  if (!targets(b, id).includes(key)) return false;
  b.aims[id] = key;
  return true;
}

/** С какой клетки идёт нападение: нужно только для рисунка. */
export const sourceOf = (b, id, key) => near(key).find((n) => b.cells[n]?.owner === lordOf(b, id)) ?? near(key).find((n) => b.cells[n]?.owner && allies(b, b.cells[n].owner, id));

/** Решает все бои хода сразу. sums: очки мини-раунда. Клетка переходит, только если у нападающего строго больше. */
export function fight(b, sums) {
  const sum = (id) => sums[id] ?? 0;
  const fights = Object.entries(b.aims)
    .map(([by, to]) => ({ by, to, from: sourceOf(b, by, to), owner: b.cells[to].owner }))
    .map((f) => ({ ...f, won: sum(f.by) > sum(f.owner), castle: Boolean(b.cells[f.to].towers) }))
    .sort((x, y) => x.castle - y.castle || sum(y.by) - sum(x.by));
  for (const f of fights) {
    const cell = b.cells[f.to];
    if (!f.won) {
      if (sum(f.owner)) b.bonus[f.owner] += VALUE.defence;
    } else if (!f.castle) {
      cell.owner = lordOf(b, f.by);
      cell.taken = true;
    } else if (cell.towers) cell.towers--;
  }
  // Замок берёт тот из сбивших последнюю башню, у кого больше сумма: в списке он первый.
  for (const f of fights.filter((x) => x.castle && x.won)) {
    if (b.cells[f.to].towers || b.cells[f.to].owner !== f.owner || allies(b, f.by, f.owner)) continue;
    f.fell = true;
    const lord = lordOf(b, f.by);
    for (const cell of Object.values(b.cells)) if (cell.owner === f.owner) cell.owner = lord;
    Object.assign(b.cells[f.to], { castle: false, ruin: true, taken: true });
    b.lords[f.owner] = b.ids.find((id) => id !== f.owner && !b.lords[id] && allies(b, id, f.owner)) ?? lord;
    b.fallen.push(f.owner);
  }
  b.fights = fights;
  b.aims = {};
}

// ---------- счёт ----------

const worth = (c) => (c.castle ? VALUE.castle : c.taken ? VALUE.taken : VALUE.land);

/** Очки земли и отбитых атак, общие у всей стороны: у хозяина с помощниками или у команды. У команды это среднее на игрока. */
export function landScore(b, id) {
  const land = Object.values(b.cells).reduce((n, c) => n + (c.owner && allies(b, c.owner, id) ? worth(c) : 0), 0);
  const sum = land + b.ids.reduce((n, other) => n + (allies(b, other, id) ? b.bonus[other] : 0), 0);
  return b.teams ? Math.round(sum / teamSize(b, lordOf(b, id))) : sum;
}

/** Места: сначала хозяева по очкам, сразу за каждым его помощники, последний взятый выше. */
export function ranking(b, music) {
  const lords = b.ids.filter((id) => lordOf(b, id) === id).sort((x, y) => landScore(b, y) - landScore(b, x) || music(y) - music(x));
  return lords.flatMap((lord) => [lord, ...b.fallen.filter((id) => lordOf(b, id) === lord).reverse()]);
}

/** Команды по местам: сначала по очкам, а павшая целиком идёт сразу за той, которой помогает. */
export function teamRanking(b, music) {
  const teams = [...new Set(b.ids.map((id) => b.teams[id]))].map((n) => b.ids.filter((id) => b.teams[id] === n));
  const total = (team) => team.reduce((n, id) => n + music(id), 0) / team.length;
  const own = (team) => sideOf(b, team[0]) === b.teams[team[0]];
  const fellAt = (team) => Math.max(...team.map((id) => b.fallen.indexOf(id)));
  const alive = teams.filter(own).sort((x, y) => landScore(b, y[0]) - landScore(b, x[0]) || total(y) - total(x));
  return alive.flatMap((team) => [team, ...teams.filter((t) => !own(t) && allies(b, t[0], team[0])).sort((x, y) => fellAt(y) - fellAt(x))]);
}
