// Правила режима «Захват»: поле из шестиугольников, раздел земли, война и замки. Без сети, времени и музыки.

export const TOWERS = 3;
const SHARES = 2; // за столько мини-раундов раздаётся вся свободная земля
const WARS = { 2: 10, 3: 7, 4: 6, 5: 4, 6: 4, 7: 3, 8: 3 }; // чем больше игроков, тем длиннее мини-раунд
const VALUE = { land: 2, castle: 10, record: 2, goal: 8 };
const MAX_RAIDS = 2; // столько нападений за ход выдерживает один игрок, а хозяин с помощниками на столько же больше за каждого
const MAX_AMPS = 2; // один вариант ответа, кроме верного, всегда остаётся

// Поле для каждого числа игроков. C замок, o земля, R золотая пластинка, A усилитель, W мастерская.
// Места равны: одинаковое число соседей, расстояние до двух ближних замков и до пластинки. Игроки идут по кругу.
const MAPS = {
  2: ['  C      ', ' o o o   ', 'A o R o A', '   o o o ', '      C  '],
  3: ['  C o    ', ' o o W o ', '  W R o C', ' o o W o ', '  C o    '],
  4: ['o C W C o', ' o o o o ', 'A o R o A', ' o o o o ', 'o C W C o'],
  5: ['    C    ', ' o o o o ', 'C o R o C', ' o o o o ', 'o A o A o', ' C o o C '],
  6: ['   C o o C   ', '  o o A o o  ', ' o W o o W o ', 'C o o R o o C', ' o A o o A o ', '  o o W o o  ', '   C o o C   '],
  7: ['  o C   C o  ', ' o o o o o o ', 'C o o o o o C', ' o W R R W o ', '  o o o o o  ', ' C o o o o C ', '  o o C o o  '],
  8: ['    C A C    ', ' o o o o o o ', 'C o o o o o C', ' A o R R o A ', 'C o o o o o C', ' o o o o o o ', '    C A C    '],
};
const POINTS = { R: 'record', A: 'amp', W: 'shop' };

// Тайные задания: сколько раз надо сделать.
const GOALS = {
  land: { 2: 3, 3: 3, 4: 2 }, // захватить клетки
  tower: { 2: 2, 3: 2, 4: 2 }, // сбить башни
  hold: { 2: 4, 3: 3, 4: 3 }, // отбить атаки
  point: { 2: 2, 3: 2, 4: 1 }, // захватить особые клетки
};

const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const parse = (key) => key.split(',').map(Number);
const around = new Map();
const near = (key) => {
  if (!around.has(key)) {
    const [q, r] = parse(key);
    around.set(key, DIRS.map(([dq, dr]) => `${q + dq},${r + dr}`));
  }
  return around.get(key);
};

export const turnsFor = (players) => SHARES + WARS[players];

/** Клетки карты и замки по кругу, начиная сверху слева. */
function readMap(rows) {
  const cells = {};
  const castles = [];
  const [midX, midY] = [(rows[0].length - 1) / 2, (rows.length - 1) / 2];
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === ' ') return;
    const r = y - Math.floor(midY);
    const key = `${(x - y) / 2},${r}`;
    cells[key] = { owner: null, ...(POINTS[c] && { point: POINTS[c] }) };
    if (c === 'C') castles.push([Math.atan2(y - midY, x - midX), key]);
  }));
  const first = Math.min(...castles.map(([angle]) => angle).filter((angle) => angle > -2.5));
  const turn = (angle) => (angle - first + 4 * Math.PI + 1e-9) % (2 * Math.PI);
  return { cells, castles: castles.sort((a, b) => turn(a[0]) - turn(b[0])).map(([, key]) => key) };
}

export function createBoard(ids, teams = null) {
  const { cells, castles } = readMap(MAPS[ids.length]);
  ids.forEach((id, i) => {
    cells[castles[i]] = { owner: id, castle: true, towers: TOWERS };
  });
  const kinds = Object.keys(GOALS);
  const from = Math.floor(Math.random() * kinds.length);
  return {
    cells,
    ids: [...ids],
    teams, // {id: номер команды} для командной игры; без неё каждый сам за себя
    lords: {}, // чей замок взяли: кому теперь помогает. В команде это уцелевший товарищ, пока такой есть
    fallen: [], // в каком порядке падали замки
    bonus: Object.fromEntries(ids.map((id) => [id, 0])),
    goals: Object.fromEntries(ids.map((id, i) => {
      const kind = kinds[(from + i) % kinds.length];
      return [id, { kind, need: GOALS[kind][ids.length] ?? (kind === 'hold' ? 2 : 1), done: 0 }];
    })),
    turn: 0,
    quota: {}, // раздел: сколько клеток ещё взять
    aims: {}, // война: на какую клетку нападает игрок
    fights: [], // чем кончились бои прошлого хода
    cuts: [], // какие земли отрезаны от замка в прошлом ходу и кому достались
    gains: [], // что дали особые клетки и задания прошлого хода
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

/** order: очередь. У кого верных ответов больше всех, берёт на клетку больше, у кого меньше всех, на клетку меньше. При равенстве поровну. */
export function shareOut(b, order, sums) {
  let left = freeCells(b).length;
  const sum = (id) => sums[id] ?? 0;
  const base = Math.floor(left / (order.length * (SHARES - b.turn + 1)));
  const [best, worst] = [sum(order[0]), sum(order.at(-1))];
  const alone = (n) => order.filter((id) => sum(id) === n).length === 1;
  const even = order.length === 2 && b.turn === SHARES; // вдвоём клеток мало: первому достаётся только лишняя, иначе он забрал бы почти всё
  b.quota = {};
  const sizes = b.ids.map((id) => teamSize(b, id));
  order.forEach((id) => {
    const place = even ? 0 : sum(id) === best && alone(best) ? 1 : sum(id) === worst && alone(worst) ? -1 : 0;
    // У меньшей команды меньше нападений, и её легче отрезать, поэтому земли у каждого чуть больше.
    const extra = b.teams && teamSize(b, id) < Math.max(...sizes) ? 1 : 0;
    b.quota[id] = Math.min(left, Math.max(1, base + place + extra));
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

/** Клетки, от которых по землям своей стороны можно дойти до её замка. */
function supplied(b) {
  const reached = new Set(keysOf(b, (c) => c.castle));
  for (const key of reached) for (const n of near(key)) if (b.cells[n]?.owner && allies(b, b.cells[n].owner, b.cells[key].owner)) reached.add(n);
  return reached;
}

/** Клетка и все связанные с ней земли той же стороны. */
function groupOf(b, key) {
  const group = new Set([key]);
  for (const k of group) for (const n of near(k)) if (b.cells[n]?.owner && allies(b, b.cells[n].owner, b.cells[key].owner)) group.add(n);
  return [...group];
}

/** Поле до боёв: чьи были клетки и замки и у каких была связь с замком. */
const snapshot = (b) => ({ cells: Object.fromEntries(Object.entries(b.cells).map(([k, c]) => [k, { ...c }])), linked: supplied(b) });

/** Есть ли у группы связь с замком, если вернуть захваченное: undo решает, чей захват отменить. */
function linkedWithout(b, before, group, undo) {
  const cells = Object.fromEntries(Object.entries(b.cells).map(([k, c]) => [k, c.owner !== before.cells[k].owner && undo(c.owner) ? before.cells[k] : c]));
  const safe = supplied({ ...b, cells });
  return group.some((k) => safe.has(k));
}

/**
 * Земли, которые потеряли связь с замком в этом ходу. Группу получает тот, кто её отрезал: без его захватов связь бы осталась.
 * Если путь перекрыли дважды, отрезавший тот, чьих захватов хватило бы и одних. Общие границы решают, только когда таких несколько.
 */
function findCuts(b, before) {
  const safe = supplied(b);
  const cuts = [];
  const seen = new Set();
  const takers = [...new Set(keysOf(b, (c, k) => c.owner !== before.cells[k].owner).map((k) => b.cells[k].owner))];
  for (const start of keysOf(b, (c, k) => c.owner && !safe.has(k))) {
    if (seen.has(start)) continue;
    const keys = groupOf(b, start);
    for (const k of keys) seen.add(k);
    if (!keys.some((k) => before.linked.has(k) && before.cells[k].owner === b.cells[k].owner)) continue; // связи не было и раньше
    const rivals = takers.filter((id) => !allies(b, id, b.cells[start].owner));
    const needed = rivals.filter((id) => linkedWithout(b, before, keys, (who) => who === id));
    const enough = needed.length ? needed : rivals.filter((id) => !linkedWithout(b, before, keys, (who) => who !== id));
    const taken = (id) => (k) => b.cells[k]?.owner === id && before.cells[k].owner !== id;
    const borders = (id) => keys.flatMap((k) => near(k).filter(taken(id)));
    const [by] = (enough.length ? enough : rivals).sort((x, y) => borders(y).length - borders(x).length);
    if (by) cuts.push({ by, owner: b.cells[start].owner, from: borders(by)[0] ?? Object.keys(b.cells).find(taken(by)), keys }); // from: откуда расходится новый цвет
  }
  return cuts;
}

/** Что отрежет игрок, если захватит эту клетку. */
export function slice(b, id, key) {
  const { towers, owner } = b.cells[key];
  if (towers) return [];
  const after = { ...b, cells: { ...b.cells, [key]: { ...b.cells[key], owner: lordOf(b, id) } } };
  return findCuts(after, snapshot(b)).filter((c) => allies(b, c.owner, owner)).flatMap((c) => c.keys);
}

/** Бои хода: у кого верных ответов больше, тот и победил. won: null, пока поровну. */
export function openFights(b, sums) {
  return Object.entries(b.aims).map(([by, to]) => {
    const { owner, towers } = b.cells[to];
    const score = [sums[by] ?? 0, sums[owner] ?? 0];
    return { by, to, from: sourceOf(b, by, to), owner, castle: Boolean(towers), score, won: score[0] === score[1] ? null : score[0] > score[1] };
  });
}

/** Применяет исход всех боёв хода сразу. */
export function fight(b, list) {
  const fights = [...list].sort((x, y) => x.castle - y.castle || y.score[0] - x.score[0]);
  b.gains = [];
  const homeOf = (id) => keysOf(b, (c) => c.castle && c.owner === lordOf(b, id))[0];
  const progress = (id, kind) => {
    const goal = b.goals[id];
    if (goal.kind !== kind || goal.done >= goal.need || ++goal.done < goal.need) return;
    b.bonus[id] += VALUE.goal;
    b.gains.push({ kind: 'goal', id, to: homeOf(id), n: VALUE.goal });
  };
  const repaired = [];
  const before = snapshot(b);
  for (const f of fights) {
    const cell = b.cells[f.to];
    if (!f.won) {
      if (f.score[1]) progress(f.owner, 'hold');
    } else if (!f.castle) {
      cell.owner = lordOf(b, f.by);
      progress(f.by, 'land');
      if (cell.point) progress(f.by, 'point');
      if (cell.point === 'shop') repaired.push(cell.owner);
    } else if (cell.towers) {
      cell.towers--;
      progress(f.by, 'tower');
    }
  }
  // Замок берёт тот из сбивших последнюю башню, у кого больше сумма: в списке он первый.
  for (const f of fights.filter((x) => x.castle && x.won)) {
    if (b.cells[f.to].towers || b.cells[f.to].owner !== f.owner || allies(b, f.by, f.owner)) continue;
    f.fell = true;
    const lord = lordOf(b, f.by);
    for (const cell of Object.values(b.cells)) if (cell.owner === f.owner) cell.owner = lord;
    Object.assign(b.cells[f.to], { castle: false, ruin: true });
    b.lords[f.owner] = b.ids.find((id) => id !== f.owner && !b.lords[id] && allies(b, id, f.owner)) ?? lord;
    b.fallen.push(f.owner);
  }
  b.cuts = findCuts(b, before);
  for (const { by, keys } of b.cuts) for (const k of keys) b.cells[k].owner = by;
  // Мастерская чинит башню того, кто её взял, если замок устоял.
  for (const id of repaired) {
    const home = homeOf(id);
    if (!home || b.cells[home].towers === TOWERS) continue;
    b.cells[home].towers++;
    b.gains.push({ kind: 'shop', id, to: home });
  }
  for (const key of keysOf(b, (c) => c.point === 'record' && c.owner)) {
    const { owner } = b.cells[key];
    b.bonus[owner] += VALUE.record;
    b.gains.push({ kind: 'record', id: owner, to: key, n: VALUE.record });
  }
  b.fights = fights;
  b.aims = {};
}

/** Сколько неверных вариантов ответа убирают игроку его усилители. */
export const ampsOf = (b, id) => Math.min(MAX_AMPS, keysOf(b, (c) => c.point === 'amp' && c.owner === lordOf(b, id)).length);

// ---------- счёт ----------

const worth = (c) => (c.castle ? VALUE.castle : VALUE.land);

/** Очки земли, пластинки и заданий. Всё, что добыли помощники, идёт хозяину, а у них самих 0: они проиграли. У команды это среднее на игрока. */
export function landScore(b, id) {
  if (!b.teams && lordOf(b, id) !== id) return 0;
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
