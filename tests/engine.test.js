// Run: node tests/engine.test.js
const assert = require('assert');
const E = require('../docs/js/engine.js');
const loc = { id: 't', category: 'hospital', counters: 5, avgServiceMin: 4, peakArrivalsPerHour: 100, open: 8, close: 14 };
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
console.log('WAITLESS engine tests');
t('mean wait ≈ people × service time ÷ counters', () => {
  const d = E.waitDistribution(loc, 50, { samples: 2000 });
  assert.ok(Math.abs(d.mean - 40) < 2.5, 'mean ' + d.mean);   // 50 × 4 ÷ 5 = 40
});
t('range is ordered P10 ≤ P50 ≤ P90', () => {
  const p = E.predict(loc, 30, { hour: 10, minute: 0, day: 2 }, 0);
  assert.ok(p.waitLow <= p.waitP50 && p.waitP50 <= p.waitHigh);
});
t('empty queue → short wait, Low crowd', () => {
  const p = E.predict(loc, 0, { hour: 10, minute: 0, day: 2 }, 0);
  assert.ok(p.waitP50 <= 2); assert.strictEqual(p.crowd, 'Low');
});
t('queue builds at peak when arrivals exceed capacity', () => {
  const q = E.forecastQueue(loc, 10, 9, 0, 1, 60); // Monday 9 AM: 125/h arrivals vs 75/h served
  assert.ok(q > 40, 'q=' + q);
});
t('closed hours are flagged', () => {
  const p = E.predict(loc, 5, { hour: 16, minute: 0, day: 2 }, 0);
  assert.strictEqual(p.open, false);
});
t('best time today picks the minimum future hour', () => {
  const b = E.bestTimeToday(loc, 60, { hour: 9, minute: 0, day: 2 });
  const fut = b.hours.filter(h => !h.past);
  assert.strictEqual(b.best.wait, Math.min(...fut.map(h => h.wait)));
});
t('accuracy metrics', () => {
  const a = E.accuracy([{ predicted: 10, actual: 12 }, { predicted: 30, actual: 50 }]);
  assert.strictEqual(a.mae, 11); assert.strictEqual(a.within10, 50); assert.strictEqual(a.bias, -11);
});
console.log(`\n${n} tests passed`);
