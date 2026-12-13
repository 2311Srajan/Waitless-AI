// Run: node tests/digital-twin.test.js
const assert = require('assert');
const Twin = require('../docs/js/digital-twin-engine.js');

const loc = {
  id: 'test-clinic',
  category: 'hospital',
  counters: 5,
  avgServiceMin: 4,
  peakArrivalsPerHour: 100,
  open: 8,
  close: 18
};
const input = {
  startingQueue: 40,
  startHour: 10,
  startMinute: 0,
  day: 2,
  horizonHours: 6,
  stepMinutes: 15,
  arrivalMultiplier: 1,
  extraCounters: 0,
  serviceImprovementPct: 0
};
let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('  ✓ ' + name);
}

console.log('WAITLESS Digital Twin tests');

test('no-op scenario exactly matches the baseline', () => {
  const r = Twin.simulate(loc, input);
  assert.deepStrictEqual(r.baseline.series, r.scenario.series);
  assert.strictEqual(r.impact.peakWaitMinutesSaved, 0);
});

test('one additional staffed counter does not increase peak wait', () => {
  const r = Twin.simulate(loc, { ...input, extraCounters: 1 });
  assert.ok(r.scenario.metrics.peakWaitMinutes <= r.baseline.metrics.peakWaitMinutes);
});

test('staggering modeled arrivals does not increase ending queue', () => {
  const r = Twin.simulate(loc, { ...input, arrivalMultiplier: 0.85 });
  assert.ok(r.scenario.metrics.endingQueue <= r.baseline.metrics.endingQueue);
});

test('a demand surge does not reduce arrivals or ending queue', () => {
  const normal = Twin.simulate(loc, input);
  const surge = Twin.simulate(loc, { ...input, arrivalMultiplier: 1.5 });
  assert.ok(surge.scenario.metrics.arrivals > normal.scenario.metrics.arrivals);
  assert.ok(surge.scenario.metrics.endingQueue >= normal.scenario.metrics.endingQueue);
});

test('metrics remain finite and non-negative', () => {
  const r = Twin.simulate(loc, { ...input, extraCounters: 2, serviceImprovementPct: 20 });
  Object.values(r.scenario.metrics).forEach((value) => {
    assert.ok(Number.isFinite(value));
    assert.ok(value >= 0);
  });
});

test('closed periods are reported in the simulation horizon', () => {
  const shortDay = { ...loc, close: 14 };
  const r = Twin.simulate(shortDay, input);
  assert.ok(r.baseline.metrics.closedMinutes > 0);
});

test('strategy ranking returns four sorted, explainable candidates', () => {
  const ranked = Twin.rankStrategies(loc, input);
  assert.strictEqual(ranked.length, 4);
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score <= ranked[i].score);
  }
  assert.ok(ranked.every((item) => item.label && Number.isFinite(item.score)));
});

test('invalid locations are rejected', () => {
  assert.throws(() => Twin.simulate({ counters: 0, avgServiceMin: 5 }, input), /counter/);
  assert.throws(() => Twin.simulate({ counters: 2, avgServiceMin: 0 }, input), /service time/);
});

test('workload metrics are reported and an extra counter shortens full-load stretches', () => {
  const base = Twin.simulate(loc, input).scenario.metrics;
  const more = Twin.simulate(loc, { ...input, extraCounters: 2 }).scenario.metrics;
  assert.ok(base.longestFullLoadMinutes <= base.fullLoadMinutes);
  assert.ok(more.longestFullLoadMinutes <= base.longestFullLoadMinutes);
  assert.strictEqual(base.extraStaffHours, 0);
  assert.ok(more.extraStaffHours > 0);
});

test('constrained planner never recommends a plan that breaks a constraint', () => {
  const c = { maxExtraCounters: 1, maxServiceImprovementPct: 10, allowArrivalShift: false, maxLongestFullLoadMinutes: 600 };
  const r = Twin.planWithConstraints(loc, input, c);
  assert.ok(r.evaluated > 0 && r.feasible.length + r.rejected.length === r.evaluated);
  r.feasible.forEach((p) => {
    assert.ok(p.plan.extraCounters <= 1);
    assert.ok(p.plan.serviceImprovementPct <= 10);
    assert.strictEqual(p.plan.arrivalMultiplier, 1);
  });
  for (let i = 1; i < r.feasible.length; i++) assert.ok(r.feasible[i - 1].score <= r.feasible[i].score);
  assert.ok(r.rejected.every((p) => p.reasons.length > 0));
});

test('planner rejects plans that overload staff and says why', () => {
  const r = Twin.planWithConstraints(loc, { ...input, startingQueue: 200 }, { maxLongestFullLoadMinutes: 15, maxExtraCounters: 5, maxServiceImprovementPct: 25 });
  const overload = r.rejected.filter((p) => p.reasons.some((x) => /in a row with no slack/.test(x)));
  assert.ok(overload.length > 0);
  if (r.recommended) assert.ok(r.recommended.metrics.longestFullLoadMinutes <= 15);
});

test('backtest is reproducible and reports calibrated-looking coverage', () => {
  const a = Twin.backtest(loc, input, { runs: 120, seed: 7 });
  const b = Twin.backtest(loc, input, { runs: 120, seed: 7 });
  assert.deepStrictEqual(a, b);
  assert.ok(a.maeMinutes >= 0 && Number.isFinite(a.biasMinutes));
  assert.ok(a.bandCoveragePct > 60 && a.bandCoveragePct <= 100);
  assert.strictEqual(a.band.length, 24); // 6 hours of 15-minute steps
  assert.ok(a.band.every((p) => p.p10 <= p.p50 + 1e-9 || p.p10 <= p.p90));
  assert.match(a.note, /not validation on real clinic data/);
});

console.log('\n' + count + ' tests passed');
