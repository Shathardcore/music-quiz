import assert from 'node:assert/strict';
import test from 'node:test';
import { aim, allies, claim, claims, createBoard, fight, landScore, lordOf, oneSideLeft, ranking, shareOut, shared, targets, turnsFor } from '../js/board.js';

const ids = (n) => ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, n);
const castleOf = (b, id) => Object.keys(b.cells).find((k) => b.cells[k].castle && b.cells[k].owner === id);

/** Поле после раздела: землю берут по кругу. */
function divided(n) {
  const b = createBoard(ids(n));
  for (b.turn = 1; b.turn <= 2; b.turn++) {
    shareOut(b, ids(n));
    while (!shared(b)) for (const id of ids(n)) if (claims(b, id).length) claim(b, id, claims(b, id)[0]);
  }
  return b;
}

for (let n = 2; n <= 8; n++) {
  test(`раздел земли на ${n}: первому больше, последнему меньше, ничьих клеток не остаётся`, () => {
    const b = createBoard(ids(n));
    assert.equal(Object.values(b.cells).filter((c) => c.castle).length, n);
    b.turn = 1;
    shareOut(b, ids(n));
    const quota = ids(n).map((id) => b.quota[id]);
    assert.ok(quota[0] > quota.at(-1) && quota.at(-1) > 0, String(quota));
    assert.equal(claim(b, 'a', castleOf(b, 'b')), false);
    assert.ok(Object.values(divided(n).cells).every((c) => c.owner));
    assert.ok(turnsFor(n) * n <= 48);
  });
}

test('нападать можно только на соседей, вдвоём только на замок', () => {
  const b = divided(4);
  for (const id of ids(4)) assert.ok(targets(b, id).every((k) => b.cells[k].owner !== id));
  const key = targets(b, 'a').find((k) => !b.cells[k].castle);
  const { owner } = b.cells[key];
  assert.ok(aim(b, 'a', key));
  for (const id of ids(4).filter((x) => x !== 'a' && x !== owner)) assert.equal(aim(b, id, key), false);
  assert.ok(aim(b, 'a', targets(b, 'a')[0]), 'до начала мини-раунда можно передумать');
});

test('бой решает сумма очков, при равенстве клетка остаётся у хозяина', () => {
  for (const [mine, theirs, won, bonus] of [[151, 150, true, 0], [150, 150, false, 1], [0, 0, false, 0]]) {
    const b = divided(2);
    const key = targets(b, 'a').find((k) => !b.cells[k].castle);
    const before = landScore(b, 'a');
    aim(b, 'a', key);
    fight(b, { a: mine, b: theirs });
    assert.equal(b.cells[key].owner, won ? 'a' : 'b');
    assert.equal(landScore(b, 'a') - before, won ? 4 : 0);
    assert.equal(b.bonus.b, bonus);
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
    fight(b, { a: 200, b: 100 });
  }
  assert.equal(b.fights[0].fell, true);
  assert.equal(lordOf(b, 'b'), 'a');
  assert.ok(allies(b, 'a', 'b'));
  assert.ok(Object.values(b.cells).every((c) => c.owner !== 'b'));
  assert.equal(b.cells[castle].castle, false);
  assert.ok(targets(b, 'b').length && targets(b, 'b').every((k) => b.cells[k].owner === 'c'));
  assert.equal(landScore(b, 'b'), landScore(b, 'a'));

  const key = targets(b, 'b').find((k) => !b.cells[k].castle);
  aim(b, 'b', key);
  fight(b, { b: 300, c: 10 });
  assert.equal(b.cells[key].owner, 'a', 'помощник добывает землю победителю');
  const places = ranking(b, () => 0);
  assert.equal(places.indexOf('b'), places.indexOf('a') + 1);

  // Замок победителя тоже может пасть, тогда вся сторона переходит к новому хозяину.
  const home = castleOf(b, 'a');
  b.cells[home].towers = 1;
  b.aims = { c: home };
  fight(b, { c: 300, a: 1 });
  assert.equal(lordOf(b, 'b'), 'c');
  assert.ok(oneSideLeft(b));
});

test('в команде на своих не нападают', () => {
  const b = divided(4);
  b.teams = { a: 1, b: 1, c: 2, d: 2 };
  assert.ok(targets(b, 'a').every((k) => ['c', 'd'].includes(b.cells[k].owner)));
});
