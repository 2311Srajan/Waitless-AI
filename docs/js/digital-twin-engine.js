/*
 * WAITLESS AI — Digital Twin simulation engine.
 * Deterministic what-if model for queue/capacity planning. It is a simulator,
 * not a source of live operational truth and never mutates the real queue.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.WaitlessTwinEngine = factory(root.WaitlessEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (Engine) {
  'use strict';

  if (!Engine) throw new Error('WaitlessEngine is required.');

  function finite(value, fallback, min, max) {
    var n = Number(value);
    if (!Number.isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }

  function simulateOnce(location, input, plan) {
    var stepMinutes = finite(input.stepMinutes, 15, 5, 60);
    var horizonHours = finite(input.horizonHours, 6, 1, 12);
    var startHour = finite(input.startHour, 10, 0, 23);
    var startMinute = finite(input.startMinute, 0, 0, 59);
    var day = Math.floor(finite(input.day, 1, 0, 6));
    var queue = Math.max(0, finite(input.startingQueue, 0, 0, 100000));
    var startingQueue = queue;
    var arrivalMultiplier = finite(plan.arrivalMultiplier, 1, 0.25, 2.5);
    var extraCounters = Math.floor(finite(plan.extraCounters, 0, 0, 20));
    var serviceImprovement = finite(plan.serviceImprovementPct, 0, 0, 50);
    var serviceMinutes = finite(location.avgServiceMin, 5, 0.25, 240) * (1 - serviceImprovement / 100);
    var counters = Math.max(1, Math.floor(finite(location.counters, 1, 1, 100)) + extraCounters);
    var servicePerMinute = counters / serviceMinutes;
    var steps = Math.ceil((horizonHours * 60) / stepMinutes);
    var arrivalsTotal = 0;
    var servedTotal = 0;
    var peakQueue = queue;
    var peakWait = queue / servicePerMinute;
    var congestedSteps = 0;
    var closedSteps = 0;
    var openSteps = 0;
    var fullLoadSteps = 0;
    var runFullLoad = 0;
    var longestFullLoadSteps = 0;
    var series = [{ elapsedMinutes: 0, queue: round(queue), waitMinutes: round(queue / servicePerMinute) }];

    for (var i = 0; i < steps; i++) {
      var elapsed = i * stepMinutes;
      var absoluteMinute = startHour * 60 + startMinute + elapsed;
      var currentDay = (day + Math.floor(absoluteMinute / 1440)) % 7;
      var minuteOfDay = ((absoluteMinute % 1440) + 1440) % 1440;
      var hour = Math.floor(minuteOfDay / 60);
      var open = Engine.isOpen(location, hour);
      var arrivals = open
        ? Engine.arrivalRate(location, hour, currentDay) * stepMinutes * arrivalMultiplier
        : 0;
      var capacity = open ? servicePerMinute * stepMinutes : 0;
      var served = Math.min(queue + arrivals, capacity);
      queue = Math.max(0, queue + arrivals - served);
      arrivalsTotal += arrivals;
      servedTotal += served;

      if (open) {
        openSteps++;
        // Every counter busy for the whole step: staff had no slack.
        if (capacity > 0 && served >= capacity - 1e-9) {
          fullLoadSteps++;
          runFullLoad++;
          if (runFullLoad > longestFullLoadSteps) longestFullLoadSteps = runFullLoad;
        } else {
          runFullLoad = 0;
        }
      } else {
        runFullLoad = 0;
      }

      var wait = queue / servicePerMinute;
      if (queue > peakQueue) peakQueue = queue;
      if (open && wait > peakWait) peakWait = wait;
      if (open && wait > 30) congestedSteps++;
      if (!open) closedSteps++;
      series.push({
        elapsedMinutes: Math.min(horizonHours * 60, elapsed + stepMinutes),
        queue: round(queue),
        waitMinutes: round(wait),
        open: open
      });
    }

    return {
      assumptions: {
        arrivalMultiplier: round(arrivalMultiplier),
        counters: counters,
        serviceMinutesPerPatient: round(serviceMinutes),
        serviceImprovementPct: round(serviceImprovement),
        stepMinutes: stepMinutes,
        horizonHours: horizonHours
      },
      metrics: {
        startingQueue: round(startingQueue),
        endingQueue: round(queue),
        peakQueue: round(peakQueue),
        peakWaitMinutes: round(peakWait),
        arrivals: round(arrivalsTotal),
        served: round(servedTotal),
        remainingDemand: round(Math.max(0, queue)),
        congestedMinutes: congestedSteps * stepMinutes,
        closedMinutes: closedSteps * stepMinutes,
        fullLoadMinutes: fullLoadSteps * stepMinutes,
        longestFullLoadMinutes: longestFullLoadSteps * stepMinutes,
        staffHours: round(counters * openSteps * stepMinutes / 60),
        extraStaffHours: round(extraCounters * openSteps * stepMinutes / 60)
      },
      series: series
    };
  }

  function round(value) {
    return Math.round((Number(value) || 0) * 10) / 10;
  }

  function simulate(location, input) {
    if (!location || typeof location !== 'object') throw new TypeError('A location is required.');
    if (!Number.isFinite(Number(location.counters)) || Number(location.counters) < 1) {
      throw new TypeError('Location must have at least one counter.');
    }
    if (!Number.isFinite(Number(location.avgServiceMin)) || Number(location.avgServiceMin) <= 0) {
      throw new TypeError('Location must have a positive average service time.');
    }
    input = input || {};
    var baseline = simulateOnce(location, input, {
      arrivalMultiplier: 1,
      extraCounters: 0,
      serviceImprovementPct: 0
    });
    var scenario = simulateOnce(location, input, {
      arrivalMultiplier: finite(input.arrivalMultiplier, 1, 0.25, 2.5),
      extraCounters: input.extraCounters,
      serviceImprovementPct: input.serviceImprovementPct
    });
    var baseWait = baseline.metrics.peakWaitMinutes;
    var scenarioWait = scenario.metrics.peakWaitMinutes;
    var reduction = baseWait > 0 ? ((baseWait - scenarioWait) / baseWait) * 100 : 0;

    return {
      baseline: baseline,
      scenario: scenario,
      impact: {
        peakWaitMinutesSaved: round(Math.max(0, baseWait - scenarioWait)),
        peakQueuePeopleReduced: round(Math.max(0, baseline.metrics.peakQueue - scenario.metrics.peakQueue)),
        peakWaitReductionPct: round(Math.max(-100, reduction)),
        endingQueuePeopleReduced: round(baseline.metrics.endingQueue - scenario.metrics.endingQueue)
      }
    };
  }

  function rankStrategies(location, input) {
    var candidates = [
      { id: 'baseline', label: 'No operational change', arrivalMultiplier: 1, extraCounters: 0, serviceImprovementPct: 0 },
      { id: 'extra-counter', label: 'Open one additional counter', arrivalMultiplier: 1, extraCounters: 1, serviceImprovementPct: 0 },
      { id: 'stagger-arrivals', label: 'Stagger arrivals by 15%', arrivalMultiplier: 0.85, extraCounters: 0, serviceImprovementPct: 0 },
      { id: 'service-flow', label: 'Improve service flow by 15%', arrivalMultiplier: 1, extraCounters: 0, serviceImprovementPct: 15 }
    ];
    return candidates.map(function (candidate) {
      var result = simulate(location, Object.assign({}, input, candidate));
      var m = result.scenario.metrics;
      return {
        id: candidate.id,
        label: candidate.label,
        metrics: m,
        impact: result.impact,
        score: round(m.peakWaitMinutes + (m.endingQueue * 0.15) + (m.congestedMinutes / 60))
      };
    }).sort(function (a, b) { return a.score - b.score; });
  }

  /* ---------- 3.0: planning under real-world constraints ---------- */

  var DEFAULT_CONSTRAINTS = {
    maxExtraCounters: 2,            // staff actually available to open extra counters
    maxServiceImprovementPct: 15,   // improvement the team believes is achievable
    allowArrivalShift: true,        // may visitors be asked to come at another time?
    maxLongestFullLoadMinutes: 120, // longest stretch staff may work with zero slack
    staffHourWeight: 0.5            // score cost of one extra staff-hour
  };

  function normaliseConstraints(c) {
    c = Object.assign({}, DEFAULT_CONSTRAINTS, c || {});
    return {
      maxExtraCounters: Math.floor(finite(c.maxExtraCounters, 2, 0, 5)),
      maxServiceImprovementPct: finite(c.maxServiceImprovementPct, 15, 0, 35),
      allowArrivalShift: c.allowArrivalShift !== false,
      maxLongestFullLoadMinutes: finite(c.maxLongestFullLoadMinutes, 120, 15, 600),
      staffHourWeight: finite(c.staffHourWeight, 0.5, 0, 10)
    };
  }

  function planLabel(p) {
    var parts = [];
    if (p.extraCounters) parts.push('+' + p.extraCounters + ' counter' + (p.extraCounters > 1 ? 's' : ''));
    if (p.serviceImprovementPct) parts.push('service ' + p.serviceImprovementPct + '% faster');
    if (p.arrivalMultiplier < 1) parts.push(Math.round((1 - p.arrivalMultiplier) * 100) + '% of arrivals moved to other times');
    return parts.length ? parts.join(' · ') : 'No operational change';
  }

  /**
   * Searches combinations of extra counters, service improvement and arrival
   * shifting, keeps only plans that respect the constraints, and ranks them.
   * Every rejected plan carries the reasons it was rejected.
   */
  function planWithConstraints(location, input, constraints) {
    var c = normaliseConstraints(constraints);
    var counterOptions = [0, 1, 2, 3, 4, 5];
    var serviceOptions = [0, 10, 15, 20, 25];
    var arrivalOptions = [1, 0.9, 0.85];
    var feasible = [];
    var rejected = [];

    counterOptions.forEach(function (extra) {
      serviceOptions.forEach(function (svc) {
        arrivalOptions.forEach(function (arr) {
          var plan = { extraCounters: extra, serviceImprovementPct: svc, arrivalMultiplier: arr };
          var reasons = [];
          if (extra > c.maxExtraCounters) reasons.push('needs ' + extra + ' extra counters; only ' + c.maxExtraCounters + ' can be staffed');
          if (svc > c.maxServiceImprovementPct) reasons.push('assumes ' + svc + '% faster service; the team believes ' + c.maxServiceImprovementPct + '% is achievable');
          if (arr < 1 && !c.allowArrivalShift) reasons.push('asks visitors to come at another time, which is not allowed here');
          var result = simulate(location, Object.assign({}, input, plan));
          var m = result.scenario.metrics;
          if (m.longestFullLoadMinutes > c.maxLongestFullLoadMinutes) {
            reasons.push('staff would work ' + m.longestFullLoadMinutes + ' min in a row with no slack (limit ' + c.maxLongestFullLoadMinutes + ')');
          }
          var entry = {
            plan: plan,
            label: planLabel(plan),
            metrics: m,
            impact: result.impact,
            score: round(m.peakWaitMinutes + m.endingQueue * 0.15 + m.congestedMinutes / 60 + m.extraStaffHours * c.staffHourWeight)
          };
          if (reasons.length) { entry.reasons = reasons; rejected.push(entry); } else feasible.push(entry);
        });
      });
    });

    feasible.sort(function (a, b) { return a.score - b.score; });
    rejected.sort(function (a, b) { return a.score - b.score; });
    // The best plan overall, ignoring constraints, shows what the constraints cost.
    var unconstrained = feasible.concat(rejected).sort(function (a, b) { return a.score - b.score; })[0];
    return {
      constraints: c,
      recommended: feasible[0] || null,
      feasible: feasible,
      rejected: rejected,
      bestIgnoringConstraints: unconstrained,
      evaluated: feasible.length + rejected.length
    };
  }

  /* ---------- 3.0: backtest the deterministic twin against a stochastic simulation ---------- */

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function poisson(lambda, rand) {
    if (lambda <= 0) return 0;
    if (lambda > 30) { // normal approximation for large rates
      var u = Math.max(rand(), 1e-12), v = rand();
      var z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
    }
    var L = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= rand(); } while (p > L);
    return k - 1;
  }

  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    var pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  /**
   * Runs the same scenario many times with random (Poisson) arrivals and
   * service completions, then measures how far the deterministic twin is from
   * the stochastic median, and whether the P10-P90 band is calibrated on runs
   * it was not built from. This checks the model against itself; it is NOT a
   * validation against real clinic data.
   */
  function backtest(location, input, options) {
    options = options || {};
    var runs = Math.floor(finite(options.runs, 200, 20, 2000));
    var rand = mulberry32(Math.floor(finite(options.seed, 2026, 0, 2147483647)));
    var plan = {
      arrivalMultiplier: finite(input.arrivalMultiplier, 1, 0.25, 2.5),
      extraCounters: input.extraCounters,
      serviceImprovementPct: input.serviceImprovementPct
    };
    var twin = simulateOnce(location, input, plan);
    var stepMinutes = twin.assumptions.stepMinutes;
    var servicePerMinute = twin.assumptions.counters / twin.assumptions.serviceMinutesPerPatient;
    var steps = twin.series.length - 1;
    var startHour = finite(input.startHour, 10, 0, 23), startMinute = finite(input.startMinute, 0, 0, 59);
    var day = Math.floor(finite(input.day, 1, 0, 6));
    var waits = []; // waits[run][step]

    for (var r = 0; r < runs; r++) {
      var queue = Math.round(Math.max(0, finite(input.startingQueue, 0, 0, 100000)));
      var row = [];
      for (var i = 0; i < steps; i++) {
        var absoluteMinute = startHour * 60 + startMinute + i * stepMinutes;
        var currentDay = (day + Math.floor(absoluteMinute / 1440)) % 7;
        var hour = Math.floor((((absoluteMinute % 1440) + 1440) % 1440) / 60);
        var open = Engine.isOpen(location, hour);
        var arrivals = open ? poisson(Engine.arrivalRate(location, hour, currentDay) * stepMinutes * plan.arrivalMultiplier, rand) : 0;
        var served = open ? Math.min(queue + arrivals, poisson(servicePerMinute * stepMinutes, rand)) : 0;
        queue = Math.max(0, queue + arrivals - served);
        row.push(queue / servicePerMinute);
      }
      waits.push(row);
    }

    // Build the band from the first half of the runs and check coverage on the second half.
    var half = Math.floor(runs / 2);
    var absErr = 0, bias = 0, inside = 0, covered = 0, checked = 0, openCount = 0;
    var band = [];
    for (var s = 0; s < steps; s++) {
      var build = waits.slice(0, half).map(function (w) { return w[s]; }).sort(function (a, b) { return a - b; });
      var all = waits.map(function (w) { return w[s]; }).sort(function (a, b) { return a - b; });
      var p10 = quantile(build, 0.1), p90 = quantile(build, 0.9), median = quantile(all, 0.5);
      var twinWait = twin.series[s + 1].waitMinutes;
      band.push({ elapsedMinutes: twin.series[s + 1].elapsedMinutes, p10: round(p10), p50: round(median), p90: round(p90), twin: twinWait });
      if (!twin.series[s + 1].open) continue;
      openCount++;
      absErr += Math.abs(twinWait - median);
      bias += twinWait - median;
      if (twinWait >= p10 - 0.05 && twinWait <= p90 + 0.05) inside++;
      for (var h = half; h < runs; h++) { checked++; if (waits[h][s] >= p10 && waits[h][s] <= p90) covered++; }
    }

    return {
      runs: runs,
      openSteps: openCount,
      maeMinutes: round(openCount ? absErr / openCount : 0),
      biasMinutes: round(openCount ? bias / openCount : 0),
      twinInsideBandPct: round(openCount ? inside / openCount * 100 : 0),
      bandCoveragePct: round(checked ? covered / checked * 100 : 0),
      targetCoveragePct: 80,
      band: band,
      note: 'Deterministic twin vs ' + runs + ' stochastic simulations of the same model. A self-consistency check, not validation on real clinic data.'
    };
  }

  return {
    simulate: simulate,
    rankStrategies: rankStrategies,
    planWithConstraints: planWithConstraints,
    backtest: backtest,
    DEFAULT_CONSTRAINTS: DEFAULT_CONSTRAINTS
  };
});
