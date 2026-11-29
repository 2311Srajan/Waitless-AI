/*
 * WAITLESS AI — in-browser queue prediction engine.
 * Same idea as ml-service (people ahead ÷ service capacity, adjusted for time of day), extended with:
 *   • multi-counter queueing model (c counters, average service time)
 *   • Monte Carlo simulation → a realistic wait RANGE (P10 / P50 / P90), not a single guess
 *   • fluid forecast of the queue for "if I reach in N minutes" and the best hour to visit today
 *   • accuracy tracking against recorded actual waits (MAE, share within ±10 min)
 * It is a transparent statistical model, not a trained neural network. Runs offline, no keys.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WaitlessEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Hourly demand profile (arrivals per hour relative to peak = 1.0), by category */
  var PROFILES = {
    hospital:   [0, 0, 0, 0, 0, 0, 0, 0.25, 0.75, 1.0, 1.0, 0.95, 0.8, 0.55, 0.3, 0.25, 0.4, 0.45, 0.35, 0.2, 0, 0, 0, 0],
    government: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.3, 0.85, 1.0, 0.95, 0.6, 0.75, 0.8, 0.55, 0.2, 0, 0, 0, 0, 0, 0],
    bank:       [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 1.0, 0.85, 0.55, 0.7, 0.6, 0.2, 0, 0, 0, 0, 0, 0, 0],
    lab:        [0, 0, 0, 0, 0, 0, 0, 0.9, 1.0, 0.85, 0.6, 0.45, 0.35, 0.3, 0.3, 0.35, 0.45, 0.55, 0.5, 0.3, 0, 0, 0, 0],
    transport:  [0, 0, 0, 0, 0, 0, 0, 0, 0.7, 1.0, 0.85, 0.6, 0.5, 0.55, 0.65, 0.75, 0.8, 0.7, 0.5, 0.3, 0, 0, 0, 0]
  };
  var DAY_FACTOR = [0.6, 1.12, 1.0, 0.95, 0.95, 1.0, 0.8]; // Sun..Sat (Monday rush, quiet Sunday)

  /* Deterministic RNG so results are reproducible in tests */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function gammaInt(k, scale, r) { // sum of k exponentials (k integer >= 1)
    var p = 0; for (var i = 0; i < k; i++) p += -Math.log(1 - r()); return p * scale;
  }
  function poisson(lambda, r) {
    if (lambda <= 0) return 0;
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(r)));
    var L = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= r(); } while (p > L);
    return k - 1;
  }
  function normal(r) { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function pct(arr, q) { var a = arr.slice().sort(function (x, y) { return x - y; }); var i = Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1)))); return a[i]; }

  /* arrivals per minute at a location for a given hour/day */
  function arrivalRate(loc, hour, day) {
    var prof = PROFILES[loc.category] || PROFILES.hospital;
    var h = Math.max(0, Math.min(23, Math.floor(hour)));
    return (loc.peakArrivalsPerHour * prof[h] * DAY_FACTOR[day % 7]) / 60;
  }
  function serviceRate(loc) { return loc.counters / loc.avgServiceMin; } // people per minute
  function isOpen(loc, hour) { return hour >= loc.open && hour < loc.close; }

  /* Fluid forecast: expected queue length after `minutes`, starting now */
  function forecastQueue(loc, queue, startHour, startMinute, day, minutes) {
    var q = queue, t = startHour * 60 + startMinute;
    for (var m = 0; m < minutes; m++) {
      var h = Math.floor((t + m) / 60) % 24;
      var lam = isOpen(loc, h) ? arrivalRate(loc, h, day) : 0;
      var mu = isOpen(loc, h) ? serviceRate(loc) : 0;
      q = Math.max(0, q + lam - mu);
    }
    return q;
  }

  /* Wait distribution for someone joining behind `ahead` people (Monte Carlo) */
  function waitDistribution(loc, ahead, opts) {
    opts = opts || {};
    var n = opts.samples || 600, r = rng(opts.seed || 42), scale = loc.avgServiceMin / loc.counters, out = [];
    var aheadInt = Math.max(0, Math.round(ahead));
    for (var i = 0; i < n; i++) {
      var a = aheadInt;
      if (opts.travelMin) { // queue uncertainty while travelling
        var noise = Math.round(normal(r) * Math.sqrt(Math.max(1, opts.travelMin * arrivalRate(loc, opts.hour || 10, opts.day || 1))));
        a = Math.max(0, aheadInt + noise);
      }
      out.push(a === 0 ? r() * scale * 0.5 : gammaInt(a, scale, r));
    }
    return { p10: pct(out, 0.1), p50: pct(out, 0.5), p90: pct(out, 0.9), mean: out.reduce(function (s, x) { return s + x; }, 0) / n };
  }

  function crowdLevel(loc, queue) {
    var perCounter = queue / loc.counters;
    if (perCounter < 3) return 'Low';
    if (perCounter < 8) return 'Moderate';
    return 'High';
  }

  function trendOf(loc, queue, hour, minute, day) {
    var later = forecastQueue(loc, queue, hour, minute, day, 30);
    var d = later - queue;
    if (d > Math.max(2, queue * 0.12)) return 'Increasing';
    if (d < -Math.max(2, queue * 0.12)) return 'Decreasing';
    return 'Stable';
  }

  /* Main prediction. now = {hour, minute, day}; travelMin = minutes until the user reaches */
  function predict(loc, queue, now, travelMin) {
    travelMin = travelMin || 0;
    var hour = now.hour, minute = now.minute || 0, day = now.day;
    var arriveTotal = hour * 60 + minute + travelMin, arriveHour = Math.floor(arriveTotal / 60) % 24;
    var open = isOpen(loc, arriveHour);
    var aheadAtArrival = travelMin ? forecastQueue(loc, queue, hour, minute, day, travelMin) : queue;
    var dist = waitDistribution(loc, aheadAtArrival, { travelMin: travelMin, hour: hour, day: day, seed: 7 + Math.round(queue) * 31 + travelMin });
    var p50 = Math.round(dist.p50), lo = Math.round(dist.p10), hi = Math.round(dist.p90);
    var crowd = crowdLevel(loc, aheadAtArrival), trend = trendOf(loc, queue, hour, minute, day);
    var rec;
    if (!open) rec = 'Closed when you would arrive. Opens at ' + fmtHour(loc.open) + '.';
    else if (p50 <= 10) rec = 'Good time to go: short wait expected.';
    else if (p50 <= 30) rec = trend === 'Increasing' ? 'Go soon: the queue is building up.' : 'Moderate wait. Fine to go now.';
    else rec = trend === 'Decreasing' ? 'Long wait now, but it is easing. Try a little later.' : 'Long wait. Consider a better time or a nearby alternative.';
    return { waitP50: p50, waitLow: lo, waitHigh: Math.max(hi, p50), aheadAtArrival: Math.round(aheadAtArrival), crowd: crowd, trend: trend, open: open, recommendation: rec };
  }

  /* Expected wait for each remaining open hour today, plus the best hour */
  function bestTimeToday(loc, queue, now) {
    var hours = [], best = null;
    var startTotal = now.hour * 60 + (now.minute || 0);
    for (var h = loc.open; h < loc.close; h++) {
      var item = { hour: h, past: h < now.hour, open: true };
      if (h < now.hour) {
        // typical wait for that hour (steady-state estimate), shown greyed out
        item.wait = Math.round(typicalQueue(loc, h, now.day) * loc.avgServiceMin / loc.counters);
      } else {
        var mins = Math.max(0, h * 60 + 30 - startTotal); // middle of the hour
        var q = forecastQueue(loc, queue, now.hour, now.minute || 0, now.day, mins);
        item.wait = Math.round(q * loc.avgServiceMin / loc.counters);
        if (!best || item.wait < best.wait) best = item;
      }
      hours.push(item);
    }
    return { hours: hours, best: best };
  }

  /* A typical queue length for an hour: build-up from opening time using the fluid model */
  /* Random-arrival baseline: even when counters keep up on average, people still
     queue because arrivals bunch up (Sakasegawa approximation for an M/M/c queue). */
  function baselineQueue(loc, hour, day) {
    if (!isOpen(loc, hour)) return 0;
    var c = loc.counters, rho = Math.min(0.97, arrivalRate(loc, hour, day) / serviceRate(loc));
    if (rho <= 0) return 0;
    return Math.pow(rho, Math.sqrt(2 * (c + 1))) / (1 - rho);
  }
  function typicalQueue(loc, hour, day) {
    if (!isOpen(loc, hour)) return 0;
    return forecastQueue(loc, 0, loc.open, 0, day, (hour - loc.open) * 60 + 30) + baselineQueue(loc, hour, day);
  }

  /* Live simulation step: dtMin simulated minutes */
  function step(loc, queue, hour, day, dtMin, r) {
    if (!isOpen(loc, hour)) return Math.max(0, queue - serviceRate(loc) * dtMin * 2);
    var arrivals = poisson(arrivalRate(loc, hour, day) * dtMin, r);
    var served = poisson(Math.min(queue + arrivals, serviceRate(loc) * dtMin), r);
    return Math.max(0, queue + arrivals - served);
  }

  /* Accuracy of predictions vs actual waits */
  function accuracy(obs) {
    if (!obs.length) return { n: 0, mae: null, within10: null, bias: null };
    var abs = 0, bias = 0, w = 0;
    obs.forEach(function (o) { var e = o.predicted - o.actual; abs += Math.abs(e); bias += e; if (Math.abs(e) <= 10) w++; });
    return { n: obs.length, mae: Math.round(abs / obs.length * 10) / 10, within10: Math.round(w / obs.length * 100), bias: Math.round(bias / obs.length * 10) / 10 };
  }

  function fmtHour(h) { var hh = ((h + 11) % 12) + 1; return hh + (h < 12 ? ' AM' : ' PM'); }

  return {
    PROFILES: PROFILES, arrivalRate: arrivalRate, serviceRate: serviceRate, isOpen: isOpen,
    forecastQueue: forecastQueue, waitDistribution: waitDistribution, predict: predict,
    bestTimeToday: bestTimeToday, typicalQueue: typicalQueue, baselineQueue: baselineQueue, step: step, accuracy: accuracy,
    crowdLevel: crowdLevel, trendOf: trendOf, rng: rng, fmtHour: fmtHour
  };
});
