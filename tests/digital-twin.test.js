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

console.log('\n' + count + ' tests passed');
