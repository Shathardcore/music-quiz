import assert from 'node:assert/strict';
import test from 'node:test';
import { aim, allies, ampsOf, claim, claims, createBoard, fight, landScore, lordOf, oneSideLeft, openFights, ranking, shareOut, shared, slice, targets, teamRanking, turnsFor } from '../js/board.js';

const ids = (n) => ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, n);
const castleOf = (b, id) => Object.keys(b.cells).find((k) => b.cells[k].castle && b.cells[k].owner === id);

/** Ход войны, где ничьи сразу остаются за хозяином. */
const war = (b, sums) => fight(b, openFights(b, sums).map((f) => ({ ...f, won: f.won ?? false })));

/** Поле после раздела: землю берут по кругу. */
function divided(n) {
  const b = createBoard(ids(n));
  for (b.turn = 1; b.turn <= 2; b.turn++) {
    shareOut(b, ids(n), {});
    while (!shared(b)) for (const id of ids(n)) if (claims(b, id).length) claim(b, id, claims(b, id)[0]);
  }
  return b;
}

for (let n = 2; n <= 8; n++) {
  test(`раздел земли на ${n}: первому больше, последнему меньше, ничьих клеток не остаётся`, () => {
    const b = createBoard(ids(n));
    assert.equal(Object.values(b.cells).filter((c) => c.castle).length, n);
    b.turn = 1;
    shareOut(b, ids(n), Object.fromEntries(ids(n).map((id, i) => [id, n - i])));
    const quota = ids(n).map((id) => b.quota[id]);
    assert.ok(quota[0] > quota.at(-1) && quota.at(-1) > 0, String(quota));
    assert.equal(claim(b, 'a', castleOf(b, 'b')), false);
    assert.ok(Object.values(divided(n).cells).every((c) => c.owner));
    assert.ok(turnsFor(n) * n <= 48);
  });
}

test('вдвоём во втором разделе разница в одну клетку', () => {
  const b = createBoard(ids(2));
  for (b.turn = 1; b.turn <= 2; b.turn++) {
    shareOut(b, ids(2), {});
    if (b.turn === 1) while (!shared(b)) for (const id of ids(2)) if (claims(b, id).length) claim(b, id, claims(b, id)[0]);
  }
  b.turn = 2;
  shareOut(b, ids(2), { a: 2, b: 0 });
  assert.deepEqual(b.quota, { a: 4, b: 3 });
});

test('нападать можно только на соседей, вдвоём только на замок', () => {
  const b = divided(4);
  for (const id of ids(4)) assert.ok(targets(b, id).every((k) => b.cells[k].owner !== id));
  const key = targets(b, 'a').find((k) => !b.cells[k].castle);
  const { owner } = b.cells[key];
  assert.ok(aim(b, 'a', key));
  for (const id of ids(4).filter((x) => x !== 'a' && x !== owner)) assert.equal(aim(b, id, key), false);
  assert.ok(aim(b, 'a', targets(b, 'a')[0]), 'до начала мини-раунда можно передумать');
});

test('бой решает число верных ответов', () => {
  for (const [mine, theirs, won] of [[3, 2, true], [2, 2, false], [0, 0, false]]) {
    const b = divided(2);
    for (const cell of Object.values(b.cells)) delete cell.point;
    const key = targets(b, 'a').find((k) => !b.cells[k].castle);
    const before = landScore(b, 'a');
    aim(b, 'a', key);
    war(b, { a: mine, b: theirs });
    assert.equal(b.cells[key].owner, won ? 'a' : 'b');
    assert.equal(landScore(b, 'a') - before, won ? 2 : 0);
    assert.equal(b.bonus.b, 0);
  }
});

test('после третьей башни земли переходят победителю, а проигравший помогает ему', () => {
  const b = divided(3);
  const castle = castleOf(b, 'b');
  const [side] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([q, r]) => castle.split(',').map(Number).map((v, i) => v + [q, r][i]).join(',')).filter((k) => b.cells[k] && !b.cells[k].castle);
  b.cells[side].owner = 'a';
  for (let i = 0; i < 3; i++) {
    assert.equal(b.cells[castle].towers, 3 - i);
    assert.ok(aim(b, 'a', castle));
    war(b, { a: 200, b: 100 });
  }
  assert.equal(b.fights[0].fell, true);
  assert.equal(lordOf(b, 'b'), 'a');
  assert.ok(allies(b, 'a', 'b'));
  assert.ok(Object.values(b.cells).every((c) => c.owner !== 'b'));
  assert.equal(b.cells[castle].castle, false);
  assert.ok(targets(b, 'b').length && targets(b, 'b').every((k) => b.cells[k].owner === 'c'));
  assert.equal(landScore(b, 'b'), 0, 'у помощника своих очков нет');
  b.bonus.b += 8;
  assert.equal(landScore(b, 'a'), Object.values(b.cells).reduce((n, c) => n + (c.owner !== 'a' ? 0 : c.castle ? 10 : 2), 0) + b.bonus.a + b.bonus.b, 'его задание засчитано хозяину');

  const key = targets(b, 'b').find((k) => !b.cells[k].castle);
  aim(b, 'b', key);
  war(b, { b: 300, c: 10 });
  assert.equal(b.cells[key].owner, 'a', 'помощник добывает землю победителю');
  assert.equal(ranking(b, (id) => (id === 'b' ? 9 : 0)).at(-1), 'b', 'помощник ниже всех, у кого замок цел');

  // Замок победителя тоже может пасть, тогда вся сторона переходит к новому хозяину.
  const home = castleOf(b, 'a');
  b.cells[home].towers = 1;
  b.aims = { c: home };
  war(b, { c: 300, a: 1 });
  assert.equal(lordOf(b, 'b'), 'c');
  assert.deepEqual(ranking(b, () => 0), ['c', 'a', 'b'], 'из павших выше продержавшийся дольше');
  assert.ok(oneSideLeft(b));
});

test('в команде на своих не нападают', () => {
  const b = divided(4);
  b.teams = { a: 1, b: 1, c: 2, d: 2 };
  assert.ok(targets(b, 'a').every((k) => ['c', 'd'].includes(b.cells[k].owner)));
});

test('павший помогает своей команде, а команда целиком переходит к тем, кто взял последний замок', () => {
  const b = createBoard(ids(6), { a: 0, b: 0, c: 1, d: 1, e: 2, f: 2 });
  for (const cell of Object.values(b.cells)) cell.owner ??= 'a';
  const take = (by, owner) => {
    const castle = castleOf(b, owner);
    b.cells[castle].towers = 1;
    b.aims = { [by]: castle };
    war(b, { [by]: 200, [owner]: 100 });
  };
  take('a', 'c');
  assert.equal(lordOf(b, 'c'), 'd');
  assert.ok(Object.values(b.cells).every((c) => c.owner !== 'c'));
  assert.ok(allies(b, 'c', 'd') && !allies(b, 'c', 'a'));
  assert.equal(landScore(b, 'c'), landScore(b, 'd'));
  take('b', 'd');
  assert.ok(allies(b, 'c', 'b') && allies(b, 'd', 'a'));
  assert.deepEqual(teamRanking(b, () => 0), [['a', 'b'], ['c', 'd'], ['e', 'f']]);
  assert.ok(!oneSideLeft(b));
  take('c', 'e');
  take('d', 'f');
  assert.ok(oneSideLeft(b));
  assert.deepEqual(teamRanking(b, () => 0).map((team) => team[0]), ['a', 'e', 'c']);
});

test('очки команды: среднее на игрока, меньшей из двух команд больше земли', () => {
  const teams = { a: 0, b: 0, c: 0, d: 1, e: 1 };
  const b = createBoard(ids(5), teams);
  assert.equal(landScore(b, 'a'), 10);
  assert.equal(landScore(b, 'd'), 10);
  b.turn = 1;
  shareOut(b, ['a', 'd', 'b', 'e', 'c'], { a: 3, d: 2, b: 2, e: 2, c: 1 });
  assert.ok(b.quota.d > b.quota.b);
});

test('места на поле равны: соседей у замков поровну, до ближних замков и до пластинки одинаково', () => {
  const dirs = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  for (let n = 2; n <= 8; n++) {
    const b = createBoard(ids(n));
    const steps = (from) => {
      const far = { [from]: 0 };
      const queue = [from];
      for (const key of queue) {
        const [q, r] = key.split(',').map(Number);
        for (const next of dirs.map(([x, y]) => `${q + x},${r + y}`)) {
          if (!b.cells[next] || next in far) continue;
          far[next] = far[key] + 1;
          queue.push(next);
        }
      }
      return far;
    };
    const castles = ids(n).map((id) => castleOf(b, id));
    const near = castles.map((k) => castles.map((c) => steps(k)[c]).sort((x, y) => x - y).slice(1, 3).join());
    assert.equal(new Set(near).size, 1, `${n}: ${near}`);
    const records = Object.keys(b.cells).filter((k) => b.cells[k].point === 'record');
    const far = castles.map((k) => Math.min(...records.map((r) => steps(k)[r])));
    assert.ok(Math.max(...far) - Math.min(...far) <= 1, `${n}: ${far}`);
    assert.equal(Object.keys(steps(castles[0])).length, Object.keys(b.cells).length, 'поле цельное');
  }
});

test('особые клетки: пластинка даёт очки каждый ход, мастерская чинит башню, усилитель убирает варианты', () => {
  const b = divided(4);
  const at = (point) => Object.keys(b.cells).find((k) => b.cells[k].point === point);
  for (const cell of Object.values(b.cells)) if (cell.point) cell.owner = 'b';
  Object.assign(b.goals.a, { kind: 'land', need: 1, done: 0 });
  b.cells[castleOf(b, 'a')].towers = 1;
  assert.deepEqual([ampsOf(b, 'a'), ampsOf(b, 'b')], [0, 2]);
  const before = b.bonus.b;
  b.aims = { a: at('shop') };
  war(b, { a: 2, b: 1 });
  assert.equal(b.cells[castleOf(b, 'a')].towers, 2);
  assert.equal(b.bonus.b, before + 2);
  assert.deepEqual(b.gains.map((g) => g.kind), ['goal', 'shop', 'record']);
  assert.equal(b.bonus.a, 8, 'задание выполнено');
});

test('отрезанные от замка земли переходят тому, кто их отрезал', () => {
  const b = createBoard(ids(2));
  const own = (id, ...keys) => keys.forEach((k) => { b.cells[k].owner = id; });
  const [top, bottom] = [castleOf(b, 'a'), castleOf(b, 'b')];
  const rows = Object.keys(b.cells).filter((k) => ![top, bottom].includes(k));
  own('b', ...rows);
  own('a', ...rows.filter((k) => k.split(',')[1] === '1'));
  // Теперь нижний ряд у a, и всё выше него отрезано от замка b ещё до боёв: так земли не переходят.
  b.aims = { a: rows.find((k) => k.split(',')[1] === '0') };
  war(b, { a: 2, b: 0 });
  assert.equal(b.cuts.length, 0);

  own('b', ...rows);
  const bridge = rows.filter((k) => k.split(',')[1] === '1');
  own('a', ...bridge.slice(0, -1), ...rows.filter((k) => k.split(',')[1] === '-1'));
  const [end, joint, ...middle] = rows.filter((k) => k.split(',')[1] === '0');
  own('a', end, joint);
  const cut = slice(b, 'a', bridge.at(-1));
  assert.deepEqual([...cut].sort(), [...middle].sort());
  b.aims = { a: bridge.at(-1) };
  const before = landScore(b, 'a');
  war(b, { a: 2, b: 0 });
  assert.ok(middle.every((k) => b.cells[k].owner === 'a'));
  const income = 2 * Object.values(b.cells).filter((c) => c.point === 'record').length;
  assert.equal(landScore(b, 'a') - before, 2 * (middle.length + 1) + income + b.gains.filter((g) => g.kind === 'goal').length * 8);
});

/** Поле по рисунку: буква на клетку, строки сверху вниз. Большие буквы: замки. at(строка, номер в строке) даёт ключ клетки. */
function drawn(rows, teams) {
  const b = createBoard(ids(rows.join('').replace(/[^A-Z]/g, '').length), teams);
  const lines = {};
  for (const k of Object.keys(b.cells)) (lines[k.split(',')[1]] ??= []).push(k);
  const keys = Object.keys(lines).sort((x, y) => x - y).map((r) => lines[r].sort((x, y) => parseFloat(x) - parseFloat(y)));
  rows.forEach((row, y) => row.split(' ').forEach((c, x) => {
    const cell = b.cells[keys[y][x]];
    cell.owner = c.toLowerCase();
    assert.equal(Boolean(cell.castle), c !== c.toLowerCase(), 'замки на своих местах');
  }));
  return { b, at: (y, x) => keys[y][x] };
}

test('отрезанное получает отрезавший, даже если другой в том же ходу взял клетку рядом и отрезал его самого', () => {
  const { b, at } = drawn(['A a', 'a a b b', 'a b b B', 'a c b b', 'C b']);
  assert.deepEqual(slice(b, 'c', at(2, 0)), [at(3, 0)]);
  b.aims = { c: at(2, 0), b: at(3, 1) };
  war(b, { a: 0, b: 3, c: 2 });
  assert.equal(b.cells[at(3, 1)].owner, 'b');
  assert.equal(b.cells[at(3, 0)].owner, 'c');
  assert.deepEqual(b.cuts, [{ by: 'c', owner: 'a', from: at(2, 0), keys: [at(3, 0)] }]);
});

test('отрезанное не достаётся тому, кто взял клетку рядом, но путь к замку не рвал', () => {
  // Путь a к замку один, слева. Его рвёт c, а b забирает тупик с другой стороны.
  const { b, at } = drawn(['A b', 'a b b b', 'a a b B', 'c a b b', 'C c']);
  b.aims = { b: at(2, 1), c: at(2, 0) };
  war(b, { a: 0, b: 3, c: 2 });
  assert.deepEqual(b.cuts.map((c) => [c.by, c.keys]), [['c', [at(3, 1)]]]);
});

test('путь к замку разорвали вместе: отрезанное у того, у кого с ним больше границ', () => {
  // Из угла к замку a два пути: слева и через середину. Поодиночке ни c, ни b его не отрезает.
  const { b, at } = drawn(['A a', 'a a b b', 'a a b B', 'a a c b', 'C c']);
  b.aims = { b: at(2, 1), c: at(2, 0) };
  assert.deepEqual([slice(b, 'b', at(2, 1)), slice(b, 'c', at(2, 0))], [[], []]);
  war(b, { a: 0, b: 2, c: 2 });
  assert.equal(b.cuts.length, 1);
  assert.equal(b.cuts[0].by, 'c');
});

test('команды: из двух союзников отрезанное получает тот, кто рвал путь', () => {
  const teams = { a: 0, b: 1, c: 0, d: 1 };
  const rows = ['a A b B b', 'a a b b', 'd a b b c', 'a c b c', 'd D d C c'];
  const { b, at } = drawn(rows, teams);
  b.aims = { b: at(3, 1), d: at(2, 1) };
  war(b, { a: 0, b: 3, c: 0, d: 2 });
  assert.deepEqual(b.cuts, [{ by: 'd', owner: 'a', from: at(2, 1), keys: [at(3, 0)] }]);

  // Пока есть путь к замку союзника, земля не отрезана.
  const linked = drawn(rows.with(3, 'a c c c'), teams);
  assert.deepEqual(slice(linked.b, 'd', at(2, 1)), []);
});
