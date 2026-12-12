'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { clean, replay, nextPair, suggestedPicks, ranking, pairKey } = require('../src/ranker.js');

const makeItems = n => Array.from({ length: n }, (_, i) => ({ id: `item-${i + 1}`, title: `Item ${i + 1}` }));
const seeded = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

test('repeated preference overrides the starting order', () => {
  const items = makeItems(30);
  const events = Array.from({ length: 40 }, () => ({ a: 'item-30', b: 'item-1', result: 1 }));
  const model = replay(items, events, { useStartingOrder: true });
  assert(model.ranks.get('item-30') < model.ranks.get('item-1'));
});

test('without a starting order, list position only breaks ties', () => {
  const items = makeItems(5);
  assert.deepEqual(replay(items, []).order.map(i => i.id), items.map(i => i.id));
  const model = replay(items, [{ a: 'item-5', b: 'item-4', result: 1 }]);
  assert.equal(model.order[0].id, 'item-5');
});

test('a tie favors neither side and reduces uncertainty', () => {
  const items = makeItems(2);
  const model = replay(items, [{ a: 'item-1', b: 'item-2', result: 0.5 }]);
  const a = model.ratings.get('item-1'), b = model.ratings.get('item-2');
  assert.equal(a.score, b.score);
  assert(a.variance < 4);
  assert.equal(a.ties, 1);
});

test('skips do not train the model', () => {
  const items = makeItems(10);
  const skipped = replay(items, [{ a: 'item-1', b: 'item-2', result: 'skip' }]);
  assert.deepEqual(skipped.order, replay(items, []).order);
  assert.equal(skipped.ratings.get('item-1').played, 0);
});

test('wins and losses are recorded on both sides', () => {
  const items = makeItems(3);
  const model = replay(items, [{ a: 'item-1', b: 'item-2', result: 0 }]);
  assert.equal(model.ratings.get('item-2').wins, 1);
  assert.equal(model.ratings.get('item-1').losses, 1);
});

test('clean keeps valid picks and sets aside picks for removed items', () => {
  const items = makeItems(3);
  const { events, dropped } = clean([
    { a: 'item-1', b: 'item-2', result: 1, at: '2026-01-01' },
    { a: 'item-1', b: 'gone', result: 0 },
  ], items);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'pair');
  assert.equal(dropped, 1);
});

test('clean rejects malformed history', () => {
  const items = makeItems(3);
  assert.throws(() => clean('nope', items));
  assert.throws(() => clean([{ a: 'item-1', b: 'item-1', result: 1 }], items));
  assert.throws(() => clean([{ a: 'item-1', b: 'item-2', result: 2 }], items));
  assert.throws(() => clean([{ kind: 'thumbs', a: 'item-1', b: 'item-2', result: 1 }], items));
  assert.throws(() => clean([null], items));
});

test('numeric ids from older files are accepted as text', () => {
  const items = [{ id: '1', title: 'One' }, { id: '2', title: 'Two' }];
  assert.equal(clean([{ a: 1, b: 2, result: 1 }], items).events[0].a, '1');
});

test('adaptive matchups reach every item without immediate repeats', () => {
  const items = makeItems(115);
  const random = seeded(271828);
  const history = [];
  for (let i = 0; i < 500; i++) {
    const model = replay(items, history);
    const pair = nextPair(items, model, history, random);
    assert.notEqual(pair.a, pair.b);
    const recent = history.slice(-10).map(e => pairKey(e.a, e.b));
    assert(!recent.includes(pairKey(pair.a, pair.b)), 'repeated a recent matchup');
    history.push({ kind: 'pair', a: pair.a, b: pair.b, result: random() < 0.5 ? 1 : 0 });
  }
  const model = replay(items, history);
  assert.equal([...model.ratings.values()].filter(r => r.played > 0).length, 115);
  assert.equal(new Set(model.order.map(i => i.id)).size, 115);
});

test('a consistent chooser recovers their true order', () => {
  const items = makeItems(20);
  const truth = new Map(items.map((item, i) => [item.id, 20 - i])); // item-1 is best
  const shuffled = [...items].reverse();
  const random = seeded(42);
  const history = [];
  for (let i = 0; i < suggestedPicks(20); i++) {
    const pair = nextPair(shuffled, replay(shuffled, history), history, random);
    history.push({ kind: 'pair', a: pair.a, b: pair.b, result: truth.get(pair.a) > truth.get(pair.b) ? 1 : 0 });
  }
  const order = replay(shuffled, history).order.map(i => i.id);
  // Spearman rank correlation between the learned order and the true order.
  const n = order.length;
  const d2 = order.reduce((sum, id, i) => sum + (i - (20 - truth.get(id))) ** 2, 0);
  const rho = 1 - (6 * d2) / (n * (n * n - 1));
  assert(rho > 0.85, `rank correlation was ${rho.toFixed(2)}`);
  assert(order.slice(0, 3).includes('item-1'), 'the true favorite should be near the top');
});

test('nextPair needs two items; suggestedPicks scales with list size', () => {
  const one = makeItems(1);
  assert.equal(nextPair(one, replay(one, []), []), null);
  assert.equal(suggestedPicks(1), 0);
  assert.equal(suggestedPicks(2), 1);
  assert(suggestedPicks(100) > suggestedPicks(10));
});

test('ranking rows are plain data for exports', () => {
  const items = makeItems(3);
  const rows = ranking(replay(items, [{ a: 'item-3', b: 'item-1', result: 1 }]));
  assert.equal(rows[0].id, 'item-3');
  assert.deepEqual(Object.keys(rows[0]), ['rank', 'id', 'title', 'score', 'uncertainty', 'comparisons', 'wins', 'losses', 'ties']);
});

test('small lists keep rotating pairs after every pair has been seen recently', () => {
  const items = makeItems(3);
  const random = seeded(7);
  const history = [];
  const keys = [];
  for (let i = 0; i < 9; i++) {
    const pair = nextPair(items, replay(items, history), history, random);
    const key = pairKey(pair.a, pair.b);
    if (keys.length) assert.notEqual(key, keys[keys.length - 1], 'repeated the previous pair');
    keys.push(key);
    history.push({ kind: 'pair', a: pair.a, b: pair.b, result: 'skip' });
  }
  assert.equal(new Set(keys.slice(3, 6)).size, 3);
  assert.equal(new Set(keys.slice(6, 9)).size, 3);
});
