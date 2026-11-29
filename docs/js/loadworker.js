/*
 * WAITLESS AI — one virtual user for the live load test.
 * Runs in its own thread (Web Worker) and sends prediction requests to the real engine
 * back-to-back, timing each one. Results go to the page in small batches.
 */
/* global importScripts, WaitlessEngine, WAITLESS_LOCATIONS */
importScripts('engine.js?v=5', 'data.js?v=5');

var running = false, seed = 1;
function rnd() { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; }

self.onmessage = function (e) {
  var m = e.data || {};
  if (m.cmd === 'start') { running = true; seed = (m.seed >>> 0) || 7; loop(); }
  if (m.cmd === 'stop') running = false;
};

function loop() {
  if (!running) { self.postMessage({ done: true }); return; }
  var E = WaitlessEngine, L = WAITLESS_LOCATIONS, lat = [], errors = 0, end = performance.now() + 100;
  while (performance.now() < end) {
    // one request = a full prediction: Monte Carlo wait range + "at arrival" forecast
    var l = L[Math.floor(rnd() * L.length)];
    var req = { queue: Math.floor(rnd() * 120), now: { hour: l.open + Math.floor(rnd() * (l.close - l.open)), minute: Math.floor(rnd() * 60), day: Math.floor(rnd() * 7) }, travel: [0, 15, 30, 60][Math.floor(rnd() * 4)] };
    var t0 = performance.now();
    try {
      var p = E.predict(l, req.queue, req.now, req.travel);
      if (!(p.waitP50 >= 0) || !(p.waitHigh >= p.waitLow)) errors++;
    } catch (err) { errors++; }
    lat.push(performance.now() - t0);
  }
  self.postMessage({ lat: lat, errors: errors });
  setTimeout(loop, 0); // let 'stop' messages in
}
