/*
 * rank-and-rate: pairwise preference model.
 * Plain JavaScript with no dependencies. Runs in the browser (window.RankAndRate)
 * and in Node (require('./ranker.js')).
 *
 * Each item keeps a score and an uncertainty. A pick moves both scores toward
 * the observed result and lowers both uncertainties (a Bayesian approximation of
 * the Bradley-Terry model). The next pair favors close, uncertain matchups and
 * items that have been seen least.
 */
(function (root) {
  'use strict';

  const PRIOR_VARIANCE = 4;
  const MIN_VARIANCE = 0.08;
  const RECENT_WINDOW = 10;
  const POOL_SIZE = 24;
  const EXPLORE_RATE = 0.4;
  const MAX_EVENTS = 100000;
  const RESULTS = [0, 0.5, 1, 'skip']; // 1 = a wins, 0 = b wins, 0.5 = tie

  const sigmoid = x => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));
  const pairKey = (a, b) => (a < b ? a + '\u0000' + b : b + '\u0000' + a);
  const round = x => Math.round(x * 1000) / 1000;

  /** Keep valid picks, set aside picks for items that no longer exist. */
  function clean(events, items) {
    if (!Array.isArray(events)) throw new Error('No pick history found.');
    if (events.length > MAX_EVENTS) throw new Error('The pick history is too long.');
    const ids = new Set(items.map(item => item.id));
    const kept = [];
    let dropped = 0;
    for (const e of events) {
      if (!e || typeof e !== 'object') throw new Error('The history contains a malformed pick.');
      const a = String(e.a), b = String(e.b);
      if ((e.kind !== undefined && e.kind !== 'pair') || a === b || !RESULTS.includes(e.result)) {
        throw new Error('The history contains a malformed pick.');
      }
      if (!ids.has(a) || !ids.has(b)) { dropped++; continue; }
      kept.push({ kind: 'pair', a, b, result: e.result, at: typeof e.at === 'string' ? e.at : '' });
    }
    return { events: kept, dropped };
  }

  /** Rebuild every score from the start of the history. */
  function replay(items, events, options = {}) {
    const n = items.length;
    const index = new Map(items.map((item, i) => [item.id, i]));
    const ratings = new Map(items.map((item, i) => [item.id, {
      // Optional weak prior: earlier items start slightly ahead.
      score: options.useStartingOrder ? 0.75 - 1.5 * i / Math.max(1, n - 1) : 0,
      variance: PRIOR_VARIANCE, played: 0, wins: 0, losses: 0, ties: 0,
    }]));
    const pairs = new Map();
    for (const e of events) {
      const a = ratings.get(e.a), b = ratings.get(e.b);
      if (!a || !b || e.result === 'skip') continue;
      const p = sigmoid(a.score - b.score);
      const curvature = p * (1 - p);
      const va = a.variance, vb = b.variance;
      const denominator = 1 + curvature * (va + vb);
      const correction = (e.result - p) / denominator;
      a.score += va * correction;
      b.score -= vb * correction;
      a.variance = Math.max(MIN_VARIANCE, va - va * va * curvature / denominator);
      b.variance = Math.max(MIN_VARIANCE, vb - vb * vb * curvature / denominator);
      a.played++; b.played++;
      if (e.result === 1) { a.wins++; b.losses++; }
      else if (e.result === 0) { b.wins++; a.losses++; }
      else { a.ties++; b.ties++; }
      const k = pairKey(e.a, e.b);
      pairs.set(k, (pairs.get(k) || 0) + 1);
    }
    const order = [...items].sort((x, y) =>
      ratings.get(y.id).score - ratings.get(x.id).score || index.get(x.id) - index.get(y.id));
    const ranks = new Map(order.map((item, i) => [item.id, i + 1]));
    return { ratings, pairs, order, ranks };
  }

  /** Choose the next matchup. Returns {a, b, explore} or null with fewer than two items. */
  function nextPair(items, model, events, random = Math.random) {
    if (items.length < 2) return null;
    const recent = new Set(events.slice(-RECENT_WINDOW).map(e => pairKey(e.a, e.b)));
    const lastSeen = new Map();
    events.forEach((e, i) => lastSeen.set(pairKey(e.a, e.b), i));
    const least = Math.min(...[...model.ratings.values()].map(r => r.played));
    const explore = random() < EXPLORE_RATE;
    const anchors = items.filter(item => model.ratings.get(item.id).played === least);
    const anchor = explore ? anchors[Math.floor(random() * anchors.length)].id : null;
    const collect = (useRecent, useAnchor) => {
      const list = [];
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i].id, b = items[j].id, k = pairKey(a, b);
          if (useRecent && recent.has(k)) continue;
          if (useAnchor && anchor !== null && a !== anchor && b !== anchor) continue;
          const ra = model.ratings.get(a), rb = model.ratings.get(b);
          const p = sigmoid(ra.score - rb.score);
          const information = (ra.variance + rb.variance) * p * (1 - p);
          const coverage = 0.45 * (1 / (ra.played + 1) + 1 / (rb.played + 1));
          const score = (information + coverage) / Math.sqrt(1 + (model.pairs.get(k) || 0));
          list.push({ a, b, score, last: lastSeen.get(k) ?? -1 });
        }
      }
      return list;
    };
    let options = collect(true, true);
    if (!options.length && anchor !== null) options = collect(true, false);
    let selected;
    if (options.length) {
      options.sort((x, y) => y.score - x.score);
      const pool = options.slice(0, Math.min(POOL_SIZE, options.length));
      let draw = random() * pool.reduce((sum, o) => sum + o.score, 0);
      selected = pool[pool.length - 1];
      for (const candidate of pool) { draw -= candidate.score; if (draw <= 0) { selected = candidate; break; } }
    } else {
      // Every pair was seen inside the recent window (small lists): pick the least recently seen.
      options = collect(false, false);
      options.sort((x, y) => x.last - y.last || y.score - x.score);
      selected = options[0];
    }
    return random() < 0.5
      ? { a: selected.a, b: selected.b, explore }
      : { a: selected.b, b: selected.a, explore };
  }

  /** Rough number of picks for a dependable order: about n·log2(n)/2. */
  function suggestedPicks(count) {
    if (count < 2) return 0;
    return Math.max(count - 1, Math.round(count * Math.log2(count) / 2));
  }

  /** Plain ranking rows, used for exports and by agents reading results. */
  function ranking(model) {
    return model.order.map((item, i) => {
      const r = model.ratings.get(item.id);
      return {
        rank: i + 1, id: item.id, title: item.title,
        score: round(r.score), uncertainty: round(Math.sqrt(r.variance)),
        comparisons: r.played, wins: r.wins, losses: r.losses, ties: r.ties,
      };
    });
  }

  const api = { clean, replay, nextPair, suggestedPicks, ranking, sigmoid, pairKey };
  root.RankAndRate = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
