// Tests for the Ask AI assistant's offline answers (node tests/assistant.test.js)
const assert = require('assert');
const fs = require('fs');
global.self = global;
eval(fs.readFileSync(__dirname + '/../docs/js/data.js', 'utf8'));
const E = require('../docs/js/engine.js');
const A = require('../docs/js/assistant.js');
const L = global.WAITLESS_LOCATIONS;
const now = { hour: 11, minute: 10, day: 1 };
const rows = L.map((l) => { const q = E.typicalQueue(l, 11, 1); return { l, q, p: E.predict(l, q, now, 0), bt: E.bestTimeToday(l, q, now) }; });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

t('detects Hindi, Hinglish and English', () => {
  assert.strictEqual(A.lang('पासपोर्ट ऑफिस कब जाऊं?'), 'hi');
  assert.strictEqual(A.lang('AIIMS mein abhi kitna wait hai?'), 'hinglish');
  assert.strictEqual(A.lang('Tell me the shortest wait'), 'en');
});
t('finds places by English, Hinglish and Hindi names', () => {
  assert.deepStrictEqual(A.parse('aiims mein kitna wait', L).places, ['aiims-bhopal']);
  assert.deepStrictEqual(A.parse('आधार केंद्र में भीड़', L).places, ['aadhaar-indore']);
  assert.deepStrictEqual(A.parse('Is the hospital available?', L).places, []); // "lab" inside "available" must not match
});
t('answers with the model numbers, not invented ones', () => {
  const r = A.localAnswer('AIIMS mein abhi kitna wait hai?', rows, now);
  const aiims = rows.find((x) => x.l.id === 'aiims-bhopal');
  assert.ok(r.answer.includes(String(aiims.p.waitP50)));
  assert.deepStrictEqual(r.placeIds, ['aiims-bhopal']);
});
t('ranks the shortest waits within a city', () => {
  const r = A.localAnswer('Bhopal mein sabse kam wait kahan hai', rows, now);
  const ws = r.placeIds.map((id) => rows.find((x) => x.l.id === id).p.waitP50);
  assert.ok(r.placeIds.every((id) => rows.find((x) => x.l.id === id).l.city === 'Bhopal'));
  assert.deepStrictEqual(ws, ws.slice().sort((a, b) => a - b));
});
t('"kal" uses tomorrow\'s best time', () => {
  const r = A.localAnswer('Kal RTO kab jaun?', rows, now);
  assert.ok(/kal \(Tuesday\)/.test(r.answer));
});
t('off-topic questions get the help message', () => {
  assert.deepStrictEqual(A.localAnswer('what is the weather', rows, now).placeIds, []);
});

t('answers responsible-AI questions in English, Hinglish and Hindi', () => {
  const en = A.localAnswer('What are the ethics and privacy safeguards?', rows, now);
  const hi = A.localAnswer('रोगी की गोपनीयता और नैतिकता कैसे सुरक्षित है?', rows, now);
  const hinglish = A.localAnswer('Is patient data safe? AI ethical hai?', rows, now);
  assert.strictEqual(en.topic, 'responsible-ai');
  assert.strictEqual(hi.topic, 'responsible-ai');
  assert.strictEqual(hinglish.topic, 'responsible-ai');
  assert.ok(en.answer.includes('not diagnosis'));
  assert.ok(hi.answer.includes('गोपनीय'));
  assert.ok(hinglish.answer.includes('clinical triage'));
  assert.deepStrictEqual(en.placeIds, []);
});
t('context sent to the AI lists every place and stays under the proxy cap', () => {
  const c = A.buildContext(rows, now);
  L.forEach((l) => assert.ok(c.includes(l.id)));
  assert.ok(c.length + 320 < 3500);
});

t('builds a structured agent payload with provenance and arrival forecasts', () => {
  const payload = A.buildAgentPayload('AIIMS mein kitna wait?', rows, now);
  assert.strictEqual(payload.app, 'waitless');
  assert.strictEqual(payload.version, 2);
  assert.strictEqual(payload.question, 'AIIMS mein kitna wait?');
  assert.strictEqual(payload.now.timezone, 'Asia/Kolkata');
  assert.strictEqual(payload.places.length, L.length);
  assert.strictEqual(payload.places[0].arrivalForecasts.length, 4);
  assert.ok(['staff-updated', 'simulated'].includes(payload.places[0].dataSource));
  assert.ok(payload.places[0].id);
});
console.log('\n' + n + ' tests passed');
