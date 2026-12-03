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
        closedMinutes: closedSteps * stepMinutes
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

  return { simulate: simulate, rankStrategies: rankStrategies };
});
