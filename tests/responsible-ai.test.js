// Run: node tests/responsible-ai.test.js
const assert = require('assert');
const RAI = require('../docs/js/responsible-ai.js');
const Twin = require('../docs/js/digital-twin-engine.js');

let count = 0;
function test(name, fn) { fn(); count++; console.log('  ✓ ' + name); }
console.log('WAITLESS Responsible AI tests');

const locations = [
  { id: 'h1', category: 'hospital', city: 'Bhopal', counters: 5, avgServiceMin: 4, peakArrivalsPerHour: 100, open: 8, close: 18 },
  { id: 'b1', category: 'bank', city: 'Indore', counters: 3, avgServiceMin: 6, peakArrivalsPerHour: 30, open: 10, close: 16 }
];
const many = (loc, predicted, actual, n, source = 'token') => Array.from({ length: n }, () => ({ loc, predicted, actual, source }));

test('fairness audit computes cohort error and flags under-estimation', () => {
  const obs = [...many('h1', 20, 32, 25), ...many('b1', 10, 11, 25)];
  const a = RAI.fairnessAudit(obs, locations);
  const hosp = a.byCategory.find((c) => c.cohort === 'hospital');
  const bank = a.byCategory.find((c) => c.cohort === 'bank');
  assert.strictEqual(hosp.mae, 12);
  assert.strictEqual(hosp.bias, -12);
  assert.ok(hosp.flags.some((f) => f.id === 'underestimates'));
  assert.ok(!bank.flags.some((f) => f.id === 'underestimates'));
  assert.ok(a.flaggedCohorts.includes('hospital'));
  assert.strictEqual(a.maxMaeGap, 11);
});

test('small cohorts are marked as too small to judge, not as unfair', () => {
  const a = RAI.fairnessAudit([...many('h1', 20, 40, 3), ...many('b1', 10, 10, 30)], locations);
  const hosp = a.byCategory.find((c) => c.cohort === 'hospital');
  assert.ok(hosp.flags.some((f) => f.id === 'small-sample'));
  assert.strictEqual(a.maxMaeGap, 0); // only judged cohorts count toward the gap
});

test('audit ignores unknown locations and labels simulated data', () => {
  const a = RAI.fairnessAudit([...many('h1', 10, 10, 30, 'simulated'), { loc: 'nope', predicted: 1, actual: 2 }], locations);
  assert.strictEqual(a.overall.n, 30);
  assert.strictEqual(a.simulatedSharePct, 100);
  assert.match(a.note, /simulated/);
});

const input = { startingQueue: 40, startHour: 10, startMinute: 0, day: 2, horizonHours: 6, stepMinutes: 15 };

test('ethics checks block an overloading scenario and warn on arrival shifting at a hospital', () => {
  const plan = { arrivalMultiplier: 0.85, extraCounters: 0, serviceImprovementPct: 0 };
  const result = Twin.simulate(locations[0], { ...input, ...plan, startingQueue: 300 });
  const e = RAI.scenarioEthicsChecks(locations[0], result, plan, { maxLongestFullLoadMinutes: 30 });
  assert.ok(e.blocked);
  assert.strictEqual(e.canPropose, false);
  const shift = e.checks.find((c) => c.id === 'arrival-shift');
  assert.strictEqual(shift.level, 'warn');
  assert.match(shift.detail, /urgent/);
  assert.ok(e.checks.some((c) => c.id === 'clinical-boundary' && c.level === 'pass'));
});

test('a light scenario passes without blocks', () => {
  const plan = { arrivalMultiplier: 1, extraCounters: 0, serviceImprovementPct: 0 };
  const result = Twin.simulate(locations[1], { ...input, ...plan, startingQueue: 0 });
  const e = RAI.scenarioEthicsChecks(locations[1], result, plan, { maxLongestFullLoadMinutes: 600, dataSource: 'Staff-updated in this browser' });
  assert.ok(!e.blocked);
  assert.ok(e.checks.find((c) => c.id === 'data-provenance').level === 'pass');
});

const okEthics = { blocked: false, checks: [{ id: 'x', level: 'warn', title: 'Needs extra trained staff' }] };
const t0 = new Date('2026-12-13T05:00:00Z');

test('proposals need a name, a known role, a reason and no blocking check', () => {
  assert.throws(() => RAI.createProposal({}, okEthics, { name: '', role: 'staff' }, 'r', t0), /name/);
  assert.throws(() => RAI.createProposal({}, okEthics, { name: 'A', role: 'boss' }, 'r', t0), /role/);
  assert.throws(() => RAI.createProposal({}, okEthics, { name: 'A', role: 'staff' }, ' ', t0), /reason/);
  assert.throws(() => RAI.createProposal({}, { blocked: true, checks: [] }, { name: 'A', role: 'staff' }, 'r', t0), /blocking/);
  const p = RAI.createProposal({ label: 'x' }, okEthics, { name: 'Asha', role: 'staff' }, 'Morning rush', t0);
  assert.strictEqual(p.status, 'proposed');
  assert.deepStrictEqual(p.warnings, ['Needs extra trained staff']);
  assert.strictEqual(p.audit.length, 1);
});

test('four-eyes rule, approver roles and notes on warnings are enforced', () => {
  const p = RAI.createProposal({ label: 'x' }, okEthics, { name: 'Asha', role: 'staff' }, 'Morning rush', t0);
  assert.throws(() => RAI.decide(p, { name: ' asha ', role: 'manager' }, 'approved', 'ok', t0), /four-eyes/);
  assert.throws(() => RAI.decide(p, { name: 'Ravi', role: 'staff' }, 'approved', 'ok', t0), /supervisor or manager/);
  assert.throws(() => RAI.decide(p, { name: 'Ravi', role: 'manager' }, 'approved', '', t0), /needs a note/);
  const done = RAI.decide(p, { name: 'Ravi', role: 'manager' }, 'approved', 'Two trainees cover the desk', t0);
  assert.strictEqual(done.status, 'approved');
  assert.strictEqual(done.audit.length, 2);
  assert.strictEqual(p.status, 'proposed'); // original untouched
  assert.throws(() => RAI.decide(done, { name: 'Meera', role: 'supervisor' }, 'rejected', '', t0), /already approved/);
});

test('rejection does not need a note', () => {
  const p = RAI.createProposal({ label: 'x' }, okEthics, { name: 'Asha', role: 'staff' }, 'Morning rush', t0);
  assert.strictEqual(RAI.decide(p, { name: 'Ravi', role: 'supervisor' }, 'rejected', '', t0).status, 'rejected');
});

console.log('\n' + count + ' tests passed');
