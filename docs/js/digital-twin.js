/*
 * WAITLESS AI — Digital Twin workspace.
 * A browser-side scenario lab for exploring demand/capacity changes without
 * mutating queue state. The existing live/demo app remains the source of truth.
 */
(function () {
  'use strict';

  var Engine = window.WaitlessTwinEngine;
  var RAI = window.WaitlessResponsibleAI;
  var Locations = window.WAITLESS_LOCATIONS || [];
  var PROPOSALS_KEY = 'waitless.twin.proposals.v1';
  var constraints = {
    maxExtraCounters: 2,
    maxServiceImprovementPct: 15,
    allowArrivalShift: true,
    maxLongestFullLoadMinutes: 120
  };
  var notice = '';
  var root = document.getElementById('app');
  var STORAGE_KEY = 'waitless.twin.saved.v1';
  var state = {
    locationId: 'aiims-bhopal',
    arrivalPct: 100,
    extraCounters: 0,
    serviceImprovementPct: 0,
    horizonHours: 6
  };
  var latest = null;

  if (!Engine || !RAI || !root || !Locations.length) return;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function currentClock() {
    var appState = window.WaitlessApp && window.WaitlessApp.S;
    var ms = appState && Number(appState.simNow) ? Number(appState.simNow) : Date.now();
    var d = new Date(ms + 330 * 60000);
    return {
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      day: d.getUTCDay(),
      demoClock: !!(appState && appState.demoClock)
    };
  }

  function selectedLocation() {
    return Locations.find(function (l) { return l.id === state.locationId; }) || Locations[0];
  }

  function snapshotFor(location) {
    var appState = window.WaitlessApp && window.WaitlessApp.S;
    var clock = currentClock();
    var queue = appState && appState.queues ? Number(appState.queues[location.id]) : NaN;
    if (!Number.isFinite(queue)) {
      queue = window.WaitlessEngine.typicalQueue(location, clock.hour, clock.day);
    }
    var staffUpdated = !!(appState && appState.staff && appState.staff[location.id]);
    return {
      clock: clock,
      startingQueue: Math.max(0, queue),
      source: staffUpdated ? 'Staff-updated in this browser' : 'Simulated demo queue'
    };
  }

  function getInput() {
    var location = selectedLocation();
    var snap = snapshotFor(location);
    return {
      startHour: snap.clock.hour,
      startMinute: snap.clock.minute,
      day: snap.clock.day,
      startingQueue: snap.startingQueue,
      horizonHours: state.horizonHours,
      stepMinutes: 15,
      arrivalMultiplier: state.arrivalPct / 100,
      extraCounters: state.extraCounters,
      serviceImprovementPct: state.serviceImprovementPct
    };
  }

  function number(value) {
    return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 1 });
  }

  function run() {
    var location = selectedLocation();
    latest = {
      location: location,
      input: getInput(),
      result: Engine.simulate(location, getInput()),
      strategies: Engine.rankStrategies(location, getInput()),
      createdAt: new Date().toISOString(),
      source: snapshotFor(location).source
    };
    var plan = { arrivalMultiplier: state.arrivalPct / 100, extraCounters: state.extraCounters, serviceImprovementPct: state.serviceImprovementPct };
    latest.plan = plan;
    latest.constrained = Engine.planWithConstraints(location, latest.input, constraints);
    latest.ethics = RAI.scenarioEthicsChecks(location, latest.result, plan, {
      maxLongestFullLoadMinutes: constraints.maxLongestFullLoadMinutes, dataSource: latest.source });
    latest.backtest = Engine.backtest(location, latest.input, { runs: 200, seed: 2026 });
    var appState = window.WaitlessApp && window.WaitlessApp.S;
    latest.fairness = RAI.fairnessAudit(appState && appState.obs ? appState.obs : [], Locations, {
      categoryLabel: function (k) { return (window.WAITLESS_CATEGORIES && window.WAITLESS_CATEGORIES[k] && window.WAITLESS_CATEGORIES[k].label) || k; }
    });
    return latest;
  }

  function polyline(series, maxQueue, width, height, pad) {
    return series.map(function (point, index) {
      var x = pad + (index / Math.max(1, series.length - 1)) * (width - pad * 2);
      var y = height - pad - (point.queue / maxQueue) * (height - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
  }

  function chartMarkup(base, scenario) {
    var width = 900, height = 260, pad = 24;
    var maxQueue = Math.max(10, base.metrics.peakQueue, scenario.metrics.peakQueue) * 1.15;
    var baselinePoints = polyline(base.series, maxQueue, width, height, pad);
    var scenarioPoints = polyline(scenario.series, maxQueue, width, height, pad);
    var grid = [0, 1, 2, 3].map(function (i) {
      var y = pad + (i / 3) * (height - pad * 2);
      var value = maxQueue * (1 - i / 3);
      return '<line x1="' + pad + '" y1="' + y + '" x2="' + (width - pad) + '" y2="' + y + '" class="twin-gridline"></line>' +
        '<text x="' + pad + '" y="' + (y - 6) + '" class="twin-axis-label">' + Math.round(value) + '</text>';
    }).join('');
    return '<svg class="twin-chart" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Baseline queue compared with the proposed scenario">' +
      grid +
      '<polyline points="' + baselinePoints + '" class="twin-line twin-line-base"></polyline>' +
      '<polyline points="' + scenarioPoints + '" class="twin-line twin-line-scenario"></polyline>' +
      '</svg>';
  }

  function metricCard(label, value, suffix, note) {
    return '<article class="twin-metric"><span>' + esc(label) + '</span><strong>' + esc(value) + '<small>' + esc(suffix || '') + '</small></strong><p>' + esc(note || '') + '</p></article>';
  }

  function planExplanation(plan) {
    if (plan.id === 'extra-counter') return 'This experiment increases modeled service capacity by one counter for the full simulation window.';
    if (plan.id === 'stagger-arrivals') return 'This experiment shifts 15% of modeled arrivals outside this location and time window; it does not book or notify anyone.';
    if (plan.id === 'service-flow') return 'This experiment assumes average service time improves by 15%; validate the assumption with staff before acting.';
    return 'No intervention is applied. This is the comparison baseline.';
  }

  function savedScenario() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { return null; }
  }


  function loadProposals() {
    try { return JSON.parse(localStorage.getItem(PROPOSALS_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveProposals(list) {
    try { localStorage.setItem(PROPOSALS_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  var LEVEL_ICON = { pass: '✓', warn: '!', block: '✕' };

  function constrainedMarkup(model) {
    var r = model.constrained, rec = r.recommended, best = r.bestIgnoringConstraints;
    var top = rec ? '<div class="twin-recommend-tag">BEST PLAN THAT RESPECTS YOUR LIMITS</div><h2>' + esc(rec.label) + '</h2>' +
        '<div class="twin-plan-impact">Peak wait <b>' + number(rec.metrics.peakWaitMinutes) + ' min</b> · Longest full-load stretch <b>' + number(rec.metrics.longestFullLoadMinutes) + ' min</b> · Extra staff-hours <b>' + number(rec.metrics.extraStaffHours) + '</b></div>' +
        (best && best.label !== rec.label ? '<p class="twin-small">Without your limits the model would pick <b>' + esc(best.label) + '</b> (peak wait ' + number(best.metrics.peakWaitMinutes) + ' min). That is what the limits cost.</p>' : '<p class="twin-small">Your limits do not change the best plan.</p>') +
        '<div class="twin-button-row"><button class="twin-ghost" data-twin-action="apply-plan">Load this plan into the scenario</button></div>'
      : '<div class="twin-recommend-tag warn">NO PLAN FITS THESE LIMITS</div><h2>Every option breaks a limit</h2><p class="twin-small">Relax a limit, or plan breaks and extra help outside this model.</p>';
    var rejected = r.rejected.slice(0, 4).map(function (p) {
      return '<li><b>' + esc(p.label) + '</b><small>' + esc(p.reasons.join('; ')) + '</small></li>';
    }).join('');
    return '<section class="twin-planner twin-v3">' +
      '<div class="twin-section-head"><span>04 / CONSTRAINED PLANNER</span><b>Plan within what is actually possible</b></div>' +
      '<div class="twin-planner-grid"><div class="twin-constraints">' +
        '<label>Extra counters that can be staffed <select id="tc-counters">' + [0,1,2,3,4,5].map(function (n) { return '<option' + (n === constraints.maxExtraCounters ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
        '<label>Service speed-up the team believes is possible <select id="tc-service">' + [0,10,15,20,25].map(function (n) { return '<option value="' + n + '"' + (n === constraints.maxServiceImprovementPct ? ' selected' : '') + '>' + n + '%</option>'; }).join('') + '</select></label>' +
        '<label>Longest stretch staff may work at full load <select id="tc-run">' + [60,90,120,180,240].map(function (n) { return '<option value="' + n + '"' + (n === constraints.maxLongestFullLoadMinutes ? ' selected' : '') + '>' + n + ' min</option>'; }).join('') + '</select></label>' +
        '<label class="twin-check"><input type="checkbox" id="tc-shift"' + (constraints.allowArrivalShift ? ' checked' : '') + '> Visitors may be asked to come at another time</label>' +
        '<p class="twin-small">' + r.evaluated + ' combinations tested · ' + r.feasible.length + ' fit your limits</p>' +
      '</div><div>' + top + (rejected ? '<div class="twin-rejected"><b>Ruled out, and why</b><ul>' + rejected + '</ul></div>' : '') + '</div></div>' +
    '</section>';
  }

  function ethicsMarkup(model) {
    var e = model.ethics;
    return '<section class="twin-planner twin-v3">' +
      '<div class="twin-section-head"><span>05 / RESPONSIBLE AI CHECKS</span><b>' + (e.blocked ? 'Blocked: fix before proposing' : e.warnings + ' item(s) to confirm') + '</b></div>' +
      '<ul class="twin-checks">' + e.checks.map(function (c) {
        return '<li class="' + c.level + '"><i aria-hidden="true">' + LEVEL_ICON[c.level] + '</i><span><b>' + esc(c.title) + '</b><small>' + esc(c.detail) + '</small></span><em>' + (c.level === 'block' ? 'Blocks' : c.level === 'warn' ? 'Confirm' : 'OK') + '</em></li>';
      }).join('') + '</ul>' +
    '</section>';
  }

  function approvalMarkup(model) {
    var list = loadProposals();
    var roleOpts = function (roles) { return roles.map(function (r) { return '<option value="' + r + '">' + r.charAt(0).toUpperCase() + r.slice(1) + '</option>'; }).join(''); };
    var items = list.slice().reverse().map(function (p) {
      var decideForm = p.status === 'proposed'
        ? '<div class="twin-decide"><input placeholder="Approver name" id="ap-name-' + esc(p.id) + '" aria-label="Approver name"><select id="ap-role-' + esc(p.id) + '" aria-label="Approver role">' + roleOpts(RAI.APPROVER_ROLES) + '</select>' +
          '<input placeholder="' + (p.warnings.length ? 'How will the warnings be handled? (required to approve)' : 'Note (optional)') + '" id="ap-note-' + esc(p.id) + '" aria-label="Decision note">' +
          '<button class="twin-ghost" data-twin-action="decide" data-id="' + esc(p.id) + '" data-decision="approved">Approve</button><button class="twin-ghost" data-twin-action="decide" data-id="' + esc(p.id) + '" data-decision="rejected">Reject</button></div>'
        : '';
      return '<li class="twin-proposal ' + esc(p.status) + '"><div><b>' + esc(p.scenario.label) + '</b> <span class="twin-badge">' + esc(p.status) + '</span><small>' + esc(p.scenario.locationName) + ' · peak wait ' + number(p.scenario.peakWaitMinutes) + ' min</small></div>' +
        (p.warnings.length ? '<small class="twin-warnlist">To confirm: ' + esc(p.warnings.join(', ')) + '</small>' : '') +
        '<ol class="twin-audit">' + p.audit.map(function (a) { return '<li>' + esc(new Date(a.at).toLocaleString('en-IN')) + ' · <b>' + esc(a.action) + '</b> by ' + esc(a.by) + ' (' + esc(a.role) + ')' + (a.note ? ': ' + esc(a.note) : '') + '</li>'; }).join('') + '</ol>' +
        decideForm + '</li>';
    }).join('');
    return '<section class="twin-planner twin-v3">' +
      '<div class="twin-section-head"><span>06 / HUMAN APPROVAL</span><b>A person decides. The twin never acts.</b></div>' +
      '<p class="twin-small">A proposal needs a second person, a supervisor or manager, to approve it (four-eyes rule). Approving records a decision in this browser only. It does not change any queue, roster or patient record.</p>' +
      '<div class="twin-propose"><input id="pr-name" placeholder="Your name" aria-label="Your name"><select id="pr-role" aria-label="Your role">' + roleOpts(RAI.ROLES) + '</select><input id="pr-reason" placeholder="Why this change? e.g. Monday OPD rush" aria-label="Reason">' +
        '<button class="twin-primary" data-twin-action="propose"' + (model.ethics.blocked ? ' disabled title="Fix the blocking check first"' : '') + '>Propose current scenario</button></div>' +
      (notice ? '<p class="twin-notice-line" role="status">' + esc(notice) + '</p>' : '') +
      (items ? '<ul class="twin-proposals">' + items + '</ul><div class="twin-button-row"><button class="twin-ghost" data-twin-action="export-audit">Export audit trail ↓</button></div>' : '<p class="twin-small">No proposals yet.</p>') +
    '</section>';
  }

  function backtestMarkup(model) {
    var b = model.backtest, w = 900, h = 180, pad = 22;
    var max = Math.max(5, Math.max.apply(null, b.band.map(function (p) { return Math.max(p.p90, p.twin); }))) * 1.1;
    var x = function (i) { return pad + i / Math.max(1, b.band.length - 1) * (w - pad * 2); };
    var y = function (v) { return h - pad - v / max * (h - pad * 2); };
    var area = b.band.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.p90).toFixed(1); })
      .concat(b.band.slice().reverse().map(function (p, i) { return x(b.band.length - 1 - i).toFixed(1) + ',' + y(p.p10).toFixed(1); })).join(' ');
    var line = b.band.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.twin).toFixed(1); }).join(' ');
    return '<section class="twin-planner twin-v3">' +
      '<div class="twin-section-head"><span>07 / MODEL BACKTEST</span><b>How much to trust the twin</b></div>' +
      '<div class="twin-metrics-grid">' +
        metricCard('Twin vs random runs', number(b.maeMinutes), ' min', 'Average gap from the median of ' + b.runs + ' runs') +
        metricCard('Bias', (b.biasMinutes > 0 ? '+' : '') + number(b.biasMinutes), ' min', b.biasMinutes < 0 ? 'Twin is slightly optimistic' : 'Twin is slightly cautious') +
        metricCard('P10–P90 coverage', number(b.bandCoveragePct), '%', 'Target ' + b.targetCoveragePct + '%, checked on runs the band was not built from') +
        metricCard('Twin inside band', number(b.twinInsideBandPct), '%', 'Of open 15-minute steps') +
      '</div>' +
      '<svg class="twin-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Twin wait line inside the P10 to P90 band of random simulations"><polygon points="' + area + '" class="twin-band"></polygon><polyline points="' + line + '" class="twin-line twin-line-scenario"></polyline></svg>' +
      '<p class="twin-disclaimer">' + esc(b.note) + ' Real accuracy needs recorded arrival and service timestamps.</p>' +
    '</section>';
  }

  function fairnessMarkup(model) {
    var f = model.fairness;
    var rows = function (list) {
      return list.map(function (c) {
        var flags = c.flags.map(function (x) { return '<span class="twin-flag ' + x.id + '">' + esc(x.text) + '</span>'; }).join('');
        return '<tr><td>' + esc(c.cohort) + '</td><td>' + c.n + '</td><td>' + (c.mae == null ? '—' : number(c.mae)) + '</td><td>' + (c.bias == null ? '—' : (c.bias > 0 ? '+' : '') + number(c.bias)) + '</td><td>' + (c.within10 == null ? '—' : c.within10 + '%') + '</td><td>' + (flags || '<span class="twin-flag ok">No issue found</span>') + '</td></tr>';
      }).join('');
    };
    return '<section class="twin-planner twin-v3">' +
      '<div class="twin-section-head"><span>08 / FAIRNESS AUDIT</span><b>Is the model worse for some places?</b></div>' +
      '<p class="twin-small">Prediction error from the Accuracy report, split by type of place and city. Bias below zero means people were told a <b>shorter</b> wait than they faced, the more harmful mistake. ' + esc(f.note) + ' (' + f.simulatedSharePct + '% simulated)</p>' +
      '<div class="twin-table-wrap"><table class="twin-table"><thead><tr><th>Cohort</th><th>Visits</th><th>MAE (min)</th><th>Bias (min)</th><th>Within ±10</th><th>Flags</th></tr></thead><tbody>' +
        rows(f.byCategory) + '<tr class="sep"><td colspan="6">By city</td></tr>' + rows(f.byCity) + '</tbody></table></div>' +
      '<p class="twin-disclaimer">Overall MAE ' + (f.overall.mae == null ? '—' : number(f.overall.mae) + ' min') + ' over ' + f.overall.n + ' visits · Largest gap between cohorts ' + (f.maxMaeGap == null ? '—' : number(f.maxMaeGap) + ' min') + ' · Cohorts under ' + f.settings.minN + ' visits are not judged. No demographic data is collected or used.</p>' +
    '</section>';
  }

  function render() {
    if (window.location.hash.split('/')[1] !== 'twin') return;
    var model = run();
    var place = model.location;
    var base = model.result.baseline;
    var scenario = model.result.scenario;
    var strategies = model.strategies;
    var bestPlan = strategies[0];
    var impact = model.result.impact;
    var clock = model.input;
    var saved = savedScenario();
    var places = Locations.map(function (l) {
      return '<option value="' + esc(l.id) + '"' + (l.id === state.locationId ? ' selected' : '') + '>' +
        esc(l.name + ' · ' + l.city + ' · ' + l.unit) + '</option>';
    }).join('');

    root.innerHTML =
      '<div class="twin-app">' +
        '<header class="twin-header">' +
          '<a class="twin-brand" href="#/"><span class="twin-mark">W</span><span><b>WAITLESS</b><small>INTELLIGENCE PLATFORM</small></span></a>' +
          '<nav class="twin-nav"><a href="#/">Explore</a><a href="#/ask">Ask AI</a><a href="#/staff">Staff</a><a class="active" href="#/twin">Digital Twin</a></nav>' +
          '<span class="twin-status"><i></i> SCENARIO LAB</span>' +
        '</header>' +
        '<main class="twin-main">' +
          '<section class="twin-hero">' +
            '<div class="twin-kicker">WAITLESS AI 3.0 · OPERATIONS INTELLIGENCE</div>' +
            '<h1>Test the future<br><em>before changing today.</em></h1>' +
            '<p>Simulate demand, counter capacity and service improvements. Compare the outcome before a clinic or service team changes its real operations.</p>' +
          '</section>' +
          '<section class="twin-notice"><b>Simulation only</b><span>Nothing here changes a real queue, appointment, staffing roster or patient record. Inputs are assumptions applied to the local demo model.</span><small>' + esc(model.source) + (clock.demoClock ? ' · Demo clock adjusted to a working day' : '') + '</small></section>' +
          '<section class="twin-workspace">' +
            '<aside class="twin-controls">' +
              '<div class="twin-section-head"><span>01 / MODEL INPUTS</span><b>Scenario setup</b></div>' +
              '<label for="twin-location">Location / service</label><select id="twin-location">' + places + '</select>' +
              '<div class="twin-control"><div><label for="twin-arrivals">Arrival demand</label><output id="twin-arrivals-value">' + state.arrivalPct + '%</output></div><input id="twin-arrivals" type="range" min="50" max="180" step="5" value="' + state.arrivalPct + '"><small>50% = fewer arrivals · 180% = demand surge</small></div>' +
              '<div class="twin-control"><div><label for="twin-counters">Additional counters</label><output id="twin-counters-value">+' + state.extraCounters + '</output></div><input id="twin-counters" type="range" min="0" max="5" step="1" value="' + state.extraCounters + '"><small>Assumes extra counters are staffed and ready</small></div>' +
              '<div class="twin-control"><div><label for="twin-service">Service-time improvement</label><output id="twin-service-value">' + state.serviceImprovementPct + '%</output></div><input id="twin-service" type="range" min="0" max="35" step="5" value="' + state.serviceImprovementPct + '"><small>Reduces average minutes per service</small></div>' +
              '<div class="twin-control"><div><label for="twin-horizon">Simulation horizon</label><output id="twin-horizon-value">' + state.horizonHours + ' hours</output></div><input id="twin-horizon" type="range" min="2" max="10" step="1" value="' + state.horizonHours + '"><small>Forecast resolution: 15-minute steps</small></div>' +
              '<div class="twin-button-row"><button class="twin-primary" data-twin-action="run">Run simulation ↗</button><button class="twin-ghost" data-twin-action="reset">Reset</button></div>' +
              '<div class="twin-control-foot">Baseline queue: <b>' + number(clock.startingQueue) + '</b> people · Start: <b>' + String(clock.startHour).padStart(2, '0') + ':' + String(clock.startMinute).padStart(2, '0') + ' IST</b></div>' +
            '</aside>' +
            '<div class="twin-results">' +
              '<div class="twin-section-head"><span>02 / SIMULATION OUTPUT</span><b>' + esc(place.name) + '</b></div>' +
              '<div class="twin-two-col">' +
                '<section class="twin-result-card"><div class="twin-card-label">BASELINE · NO CHANGE</div><div class="twin-result-number">' + number(base.metrics.peakWaitMinutes) + '<small>min peak wait</small></div><div class="twin-card-foot">Peak queue ' + number(base.metrics.peakQueue) + ' · End queue ' + number(base.metrics.endingQueue) + '</div></section>' +
                '<section class="twin-result-card proposed"><div class="twin-card-label">YOUR SCENARIO</div><div class="twin-result-number">' + number(scenario.metrics.peakWaitMinutes) + '<small>min peak wait</small></div><div class="twin-card-foot">Peak queue ' + number(scenario.metrics.peakQueue) + ' · End queue ' + number(scenario.metrics.endingQueue) + '</div></section>' +
              '</div>' +
              '<div class="twin-chart-panel"><div class="twin-panel-title"><div><span>QUEUE TRAJECTORY</span><b>Baseline vs proposed scenario</b></div><div class="twin-legend"><i class="base"></i>Baseline <i class="scenario"></i>Scenario</div></div>' +
                chartMarkup(base, scenario) +
                '<div class="twin-chart-caption"><span>Start of simulation</span><span>+' + state.horizonHours + ' hours</span></div>' +
              '</div>' +
              '<div class="twin-metrics-grid">' +
                metricCard('Patients served', number(scenario.metrics.served), '', 'Modeled completions during this horizon') +
                metricCard('Patients arriving', number(scenario.metrics.arrivals), '', 'Expected arrivals under this demand assumption') +
                metricCard('Peak wait reduction', number(impact.peakWaitMinutesSaved), ' min', number(impact.peakWaitReductionPct) + '% vs baseline') +
                metricCard('Congestion time', number(scenario.metrics.congestedMinutes), ' min', 'Time with modeled queue wait above 30 minutes') +
                metricCard('Longest full-load stretch', number(scenario.metrics.longestFullLoadMinutes), ' min', 'Every counter busy with no slack') +
                metricCard('Extra staff-hours', number(scenario.metrics.extraStaffHours), '', 'Needed for the added counters') +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="twin-planner">' +
            '<div class="twin-section-head"><span>03 / OPERATIONS PLANNER</span><b>Compare possible interventions</b></div>' +
            '<div class="twin-planner-grid"><div><div class="twin-recommend-tag">MODEL-RANKED EXPERIMENT</div><h2>' + esc(bestPlan.label) + '</h2><p>' + esc(planExplanation(bestPlan)) + '</p><div class="twin-plan-impact">Peak wait: <b>' + number(bestPlan.metrics.peakWaitMinutes) + ' min</b> · Ending queue: <b>' + number(bestPlan.metrics.endingQueue) + '</b></div></div>' +
              '<div class="twin-strategy-list">' + strategies.map(function (plan, index) {
                return '<div class="twin-strategy ' + (index === 0 ? 'winner' : '') + '"><span class="rank">0' + (index + 1) + '</span><span><b>' + esc(plan.label) + '</b><small>Peak ' + number(plan.metrics.peakWaitMinutes) + ' min · Ending queue ' + number(plan.metrics.endingQueue) + '</small></span><strong>' + number(plan.score) + '</strong></div>';
              }).join('') + '</div></div>' +
            '<p class="twin-disclaimer">Ranking uses a transparent heuristic combining peak wait, ending queue and congestion duration. It is an experiment shortlist, not a clinical recommendation or a guarantee that staffing or arrival changes are feasible.</p>' +
          '</section>' +
          constrainedMarkup(model) + ethicsMarkup(model) + approvalMarkup(model) + backtestMarkup(model) + fairnessMarkup(model) +
          '<section class="twin-actions"><div><b>Keep the experiment</b><p>Save the current assumptions in this browser or export the results as JSON for review.</p></div><div class="twin-button-row"><button class="twin-ghost" data-twin-action="save">Save scenario</button><button class="twin-ghost" data-twin-action="export">Export JSON ↓</button></div></section>' +
          (saved ? '<div class="twin-saved">Saved scenario found: <b>' + esc(saved.locationName || 'Previous scenario') + '</b> · ' + esc(new Date(saved.createdAt).toLocaleString()) + '</div>' : '') +
          '<footer class="twin-footer"><span>WAITLESS AI · DIGITAL TWIN</span><span>Read-only simulation · No real queue mutations</span></footer>' +
        '</main>' +
      '</div>';

    latest = model;
    notice = '';
  }

  function readControls() {
    var el;
    el = document.getElementById('twin-location'); if (el) state.locationId = el.value;
    el = document.getElementById('twin-arrivals'); if (el) state.arrivalPct = Number(el.value);
    el = document.getElementById('twin-counters'); if (el) state.extraCounters = Number(el.value);
    el = document.getElementById('twin-service'); if (el) state.serviceImprovementPct = Number(el.value);
    el = document.getElementById('twin-horizon'); if (el) state.horizonHours = Number(el.value);
  }

  function updateOutputs() {
    var pairs = [
      ['twin-arrivals-value', state.arrivalPct + '%'],
      ['twin-counters-value', '+' + state.extraCounters],
      ['twin-service-value', state.serviceImprovementPct + '%'],
      ['twin-horizon-value', state.horizonHours + ' hours']
    ];
    pairs.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el) el.textContent = pair[1];
    });
  }

  function downloadJson() {
    if (!latest) return;
    var payload = {
      product: 'Waitless AI Digital Twin',
      exportedAt: new Date().toISOString(),
      dataSource: latest.source,
      location: { id: latest.location.id, name: latest.location.name, city: latest.location.city, category: latest.location.category },
      input: latest.input,
      baseline: latest.result.baseline.metrics,
      scenario: latest.result.scenario.metrics,
      impact: latest.result.impact,
      rankedExperiments: latest.strategies.map(function (s) {
        return { id: s.id, label: s.label, score: s.score, metrics: s.metrics };
      }),
      disclaimer: 'Deterministic what-if simulation using demo demand profiles. Not a live operational forecast or clinical recommendation.'
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'waitless-digital-twin-' + latest.location.id + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  document.addEventListener('input', function (event) {
    if (event.target && /^twin-/.test(event.target.id)) {
      if (event.target.id !== 'twin-location') {
        var key = event.target.id.replace('twin-', '');
        var map = { arrivals: 'arrivalPct', counters: 'extraCounters', service: 'serviceImprovementPct', horizon: 'horizonHours' };
        if (map[key]) state[map[key]] = Number(event.target.value);
      }
      updateOutputs();
    }
  });

  function valueOf(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function restore(id, v) { var el = document.getElementById(id); if (el) el.value = v; }

  document.addEventListener('change', function (event) {
    var t = event.target;
    if (t && /^tc-/.test(t.id)) {
      if (t.id === 'tc-counters') constraints.maxExtraCounters = Number(t.value);
      if (t.id === 'tc-service') constraints.maxServiceImprovementPct = Number(t.value);
      if (t.id === 'tc-run') constraints.maxLongestFullLoadMinutes = Number(t.value);
      if (t.id === 'tc-shift') constraints.allowArrivalShift = t.checked;
      readControls();
      render();
      return;
    }
    if (event.target && event.target.id === 'twin-location') {
      state.locationId = event.target.value;
      render();
    }
  });

  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-twin-action]');
    if (!button) return;
    var action = button.getAttribute('data-twin-action');
    if (action === 'run') {
      readControls();
      render();
    } else if (action === 'reset') {
      state = { locationId: 'aiims-bhopal', arrivalPct: 100, extraCounters: 0, serviceImprovementPct: 0, horizonHours: 6 };
      render();
    } else if (action === 'save') {
      readControls();
      latest = run();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          locationId: latest.location.id,
          locationName: latest.location.name,
          createdAt: latest.createdAt,
          input: latest.input,
          result: latest.result
        }));
        render();
      } catch (error) {
        window.alert('Unable to save this scenario in browser storage.');
      }
    } else if (action === 'export') {
      downloadJson();
    } else if (action === 'apply-plan' && latest && latest.constrained.recommended) {
      var p = latest.constrained.recommended.plan;
      state.arrivalPct = Math.round(p.arrivalMultiplier * 100);
      state.extraCounters = p.extraCounters;
      state.serviceImprovementPct = p.serviceImprovementPct;
      render();
      var top = document.querySelector('.twin-workspace'); if (top) top.scrollIntoView({ behavior: 'smooth' });
    } else if (action === 'propose') {
      readControls();
      var model = run();
      try {
        var proposal = RAI.createProposal({
          label: (function () {
            var parts = [];
            if (state.extraCounters) parts.push('+' + state.extraCounters + ' counter(s)');
            if (state.serviceImprovementPct) parts.push('service ' + state.serviceImprovementPct + '% faster');
            if (state.arrivalPct !== 100) parts.push('demand ' + state.arrivalPct + '%');
            return parts.join(' · ') || 'No operational change';
          })(),
          locationId: model.location.id, locationName: model.location.name,
          input: model.input, peakWaitMinutes: model.result.scenario.metrics.peakWaitMinutes, dataSource: model.source
        }, model.ethics, { name: valueOf('pr-name'), role: valueOf('pr-role') }, valueOf('pr-reason'));
        var list = loadProposals(); list.push(proposal);
        render(); notice = saveProposals(list) ? 'Proposal recorded. A supervisor or manager must now decide.' : 'Could not save in this browser.';
        render();
      } catch (err) { render(); notice = err.message; render(); }
    } else if (action === 'decide') {
      var id = button.getAttribute('data-id');
      var all = loadProposals();
      var idx = all.findIndex(function (x) { return x.id === id; });
      if (idx < 0) return;
      try {
        all[idx] = RAI.decide(all[idx], { name: valueOf('ap-name-' + id), role: valueOf('ap-role-' + id) }, button.getAttribute('data-decision'), valueOf('ap-note-' + id));
        saveProposals(all); render(); notice = 'Decision recorded in the audit trail.'; render();
      } catch (err) { notice = err.message; var keep = { n: valueOf('ap-name-' + id), note: valueOf('ap-note-' + id) }; render(); restore('ap-name-' + id, keep.n); restore('ap-note-' + id, keep.note); }
    } else if (action === 'export-audit') {
      var blob = new Blob([JSON.stringify({ product: 'Waitless AI Digital Twin', exportedAt: new Date().toISOString(), proposals: loadProposals(),
        note: 'Decisions recorded in one browser. Approval does not change any queue, roster or patient record.' }, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'waitless-twin-audit-trail.json'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }
  });

  function addNavLink() {
    var nav = document.querySelector('.nav nav');
    if (!nav || nav.querySelector('[data-twin-nav]')) return;
    var link = document.createElement('a');
    link.href = '#/twin';
    link.textContent = 'Digital Twin';
    link.setAttribute('data-twin-nav', 'true');
    if (location.hash.split('/')[1] === 'twin') link.className = 'on';
    nav.appendChild(link);
  }

  function injectStyles() {
    if (document.getElementById('waitless-twin-styles')) return;
    var style = document.createElement('style');
    style.id = 'waitless-twin-styles';
    style.textContent = `
      .twin-app{min-height:100vh;background:radial-gradient(ellipse at 12% 0%,rgba(109,91,255,.16),transparent 36%),radial-gradient(ellipse at 92% 18%,rgba(48,205,190,.10),transparent 30%),#070b14;color:#f3f6ff;font-family:Inter,system-ui,sans-serif}
      .twin-header{max-width:1440px;margin:auto;padding:22px clamp(18px,4vw,56px);display:flex;align-items:center;justify-content:space-between;gap:24px;border-bottom:1px solid rgba(255,255,255,.09)}
      .twin-brand{display:flex;align-items:center;gap:11px;color:#f5f7ff;text-decoration:none;letter-spacing:.12em}.twin-brand span:last-child{display:grid;gap:2px}.twin-brand b{font-size:15px}.twin-brand small{font-size:9px;color:#8794ad;letter-spacing:.16em}
      .twin-mark{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(140deg,#8c7aff,#48d5c4);font-weight:900;color:#07101c}
      .twin-nav{display:flex;gap:8px;flex-wrap:wrap}.twin-nav a{color:#9ba8c0;text-decoration:none;padding:9px 12px;border-radius:10px;font-size:13px}.twin-nav a:hover,.twin-nav a.active{background:#171f31;color:#fff}
      .twin-status{font-size:10px;letter-spacing:.14em;color:#55ddc9;white-space:nowrap}.twin-status i{display:inline-block;width:7px;height:7px;background:#55ddc9;border-radius:50%;margin-right:7px;box-shadow:0 0 12px #55ddc9}
      .twin-main{max-width:1440px;margin:auto;padding:34px clamp(18px,4vw,56px) 26px}.twin-hero{max-width:840px;padding:28px 0 30px}.twin-kicker,.twin-section-head span{font-size:10px;letter-spacing:.18em;color:#65dcca;font-weight:800}.twin-hero h1{font-size:clamp(40px,6vw,76px);line-height:1.02;letter-spacing:-.055em;margin:18px 0;color:#f6f7ff}.twin-hero h1 em{font-style:normal;color:#8e83ff}.twin-hero p{max-width:720px;color:#9aa8bf;font-size:16px;line-height:1.7}
      .twin-notice{display:flex;align-items:center;gap:15px;flex-wrap:wrap;border:1px solid rgba(255,205,110,.22);background:rgba(255,190,80,.06);border-radius:14px;padding:14px 17px;color:#b8c2d5;font-size:12px}.twin-notice b{color:#ffd18a;text-transform:uppercase;font-size:10px;letter-spacing:.1em}.twin-notice span{flex:1;min-width:220px}.twin-notice small{color:#7f8da6}
      .twin-workspace{display:grid;grid-template-columns:minmax(270px,340px) minmax(0,1fr);gap:20px;margin-top:22px;align-items:start}.twin-controls,.twin-result-card,.twin-chart-panel,.twin-planner,.twin-actions{background:linear-gradient(150deg,rgba(22,31,49,.97),rgba(12,18,31,.97));border:1px solid rgba(255,255,255,.09);border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.18)}
      .twin-controls{padding:22px;position:sticky;top:14px}.twin-section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}.twin-section-head b{color:#e9edfa;font-size:14px}.twin-controls label{display:block;color:#e7ecf9;font-size:12px;font-weight:650;margin-bottom:9px}.twin-controls select{width:100%;border:1px solid rgba(255,255,255,.1);background:#101a2b;color:#f4f6ff;border-radius:10px;padding:12px;font:inherit;font-size:12px}
      .twin-control{margin-top:24px}.twin-control>div{display:flex;align-items:center;justify-content:space-between}.twin-control output{color:#63dfce;font-size:12px;font-weight:800}.twin-control input{width:100%;accent-color:#8d80ff;margin:7px 0}.twin-control small{display:block;color:#8190aa;font-size:10px;line-height:1.5}
      .twin-button-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.twin-primary,.twin-ghost{border:0;border-radius:10px;padding:12px 15px;font:inherit;font-size:12px;font-weight:800;cursor:pointer}.twin-primary{background:linear-gradient(110deg,#8574ff,#4bc9c1);color:#07111d;flex:1}.twin-ghost{background:#202b40;color:#d9e1f3}.twin-control-foot{border-top:1px solid rgba(255,255,255,.08);padding-top:14px;margin-top:18px;color:#8290a9;font-size:10px}.twin-control-foot b{color:#e5ebf8}
      .twin-results>.twin-section-head{padding:5px 2px 0}.twin-two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.twin-result-card{padding:22px}.twin-result-card.proposed{border-color:rgba(92,221,205,.35);background:linear-gradient(145deg,rgba(28,75,78,.42),rgba(14,26,39,.96))}.twin-card-label{color:#8796b0;font-size:9px;letter-spacing:.15em;font-weight:800}.twin-result-number{font-size:clamp(30px,4vw,47px);font-weight:850;color:#fff;margin:15px 0 9px;letter-spacing:-.04em}.twin-result-number small{font-size:12px;color:#9baac1;font-weight:600;letter-spacing:0;margin-left:7px}.twin-card-foot{font-size:11px;color:#9baac1}
      .twin-chart-panel{padding:22px;margin-top:14px}.twin-panel-title{display:flex;align-items:center;justify-content:space-between;gap:15px}.twin-panel-title>div:first-child{display:grid;gap:4px}.twin-panel-title span{font-size:9px;color:#6edbcb;letter-spacing:.15em;font-weight:800}.twin-panel-title b{font-size:14px}.twin-legend{font-size:10px;color:#aab5c9;display:flex;align-items:center;gap:6px}.twin-legend i{width:16px;height:3px;border-radius:5px;display:inline-block}.twin-legend .base{background:#8b83ff;margin-left:8px}.twin-legend .scenario{background:#55dac7;margin-left:8px}.twin-chart{width:100%;height:auto;display:block;margin-top:10px;overflow:visible}.twin-gridline{stroke:rgba(255,255,255,.08);stroke-width:1;stroke-dasharray:4 6}.twin-axis-label{fill:#7888a3;font-size:11px}.twin-line{fill:none;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}.twin-line-base{stroke:#8b83ff;opacity:.85}.twin-line-scenario{stroke:#55dac7}.twin-chart-caption{display:flex;justify-content:space-between;color:#7786a0;font-size:10px}
      .twin-metrics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:14px}.twin-metric{padding:16px;border:1px solid rgba(255,255,255,.08);border-radius:14px;background:#101827;min-width:0}.twin-metric>span{font-size:10px;color:#95a3bb}.twin-metric strong{display:block;font-size:25px;color:#f6f8ff;margin:8px 0 3px}.twin-metric strong small{font-size:11px;color:#6edbcb;margin-left:4px}.twin-metric p{font-size:10px;color:#7989a4;line-height:1.5;margin:0}
      .twin-planner{padding:23px;margin-top:20px}.twin-planner-grid{display:grid;grid-template-columns:minmax(240px,.8fr) minmax(0,1.2fr);gap:24px}.twin-recommend-tag{font-size:9px;letter-spacing:.15em;color:#6edbcb;font-weight:850}.twin-planner h2{font-size:25px;margin:10px 0}.twin-planner p{font-size:12px;color:#9aa8bf;line-height:1.6}.twin-plan-impact{font-size:11px;color:#b8c3d6;margin-top:17px}.twin-plan-impact b{color:#fff}.twin-strategy-list{display:grid;gap:8px}.twin-strategy{display:flex;align-items:center;gap:12px;padding:11px 13px;border:1px solid rgba(255,255,255,.08);border-radius:12px;background:#101827}.twin-strategy.winner{border-color:rgba(85,218,199,.35);background:rgba(40,111,108,.15)}.twin-strategy .rank{color:#6b7a96;font-size:10px;font-weight:800}.twin-strategy>span:nth-child(2){flex:1;min-width:0;display:grid;gap:3px}.twin-strategy b{font-size:11px;color:#e7ecf8}.twin-strategy small{font-size:10px;color:#8898b0}.twin-strategy strong{font-size:11px;color:#68ddca}.twin-disclaimer{border-top:1px solid rgba(255,255,255,.08);padding-top:13px;margin-bottom:0!important;font-size:10px!important;color:#74839e!important}
      .twin-actions{padding:18px 22px;margin-top:18px;display:flex;justify-content:space-between;align-items:center;gap:16px}.twin-actions>div:first-child b{font-size:13px}.twin-actions p{color:#8796b0;font-size:10px;margin:5px 0 0}.twin-actions .twin-button-row{margin:0}.twin-saved{color:#7e90ad;font-size:10px;margin-top:12px}.twin-saved b{color:#6edbcb}.twin-footer{display:flex;justify-content:space-between;gap:15px;padding:27px 0 10px;color:#667590;font-size:9px;letter-spacing:.08em}
      .twin-v3 .twin-small{font-size:12px;color:#9aa8bf;line-height:1.6}.twin-v3 .twin-small b{color:#e7ecf8}
      .twin-constraints{display:grid;gap:12px;align-content:start}.twin-constraints label{display:grid;gap:6px;font-size:12px;color:#dfe6f5}.twin-constraints select,.twin-propose input,.twin-propose select,.twin-decide input,.twin-decide select{border:1px solid rgba(255,255,255,.12);background:#101a2b;color:#f4f6ff;border-radius:10px;padding:10px;font:inherit;font-size:12px}
      .twin-check{display:flex!important;align-items:center;gap:8px!important}.twin-recommend-tag.warn{color:#ffb86b}
      .twin-rejected{margin-top:14px;border-top:1px solid rgba(255,255,255,.08);padding-top:12px}.twin-rejected b{font-size:12px}.twin-rejected ul{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:8px}.twin-rejected li{display:grid;gap:2px;font-size:11px;color:#dfe6f5}.twin-rejected small{color:#ff9f9f;font-size:11px}
      .twin-checks{list-style:none;padding:0;margin:0;display:grid;gap:8px}.twin-checks li{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:12px;background:#101827;border:1px solid rgba(255,255,255,.08)}.twin-checks i{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:900;font-size:12px}.twin-checks li.pass i{background:rgba(85,218,199,.18);color:#55dac7}.twin-checks li.warn i{background:rgba(255,184,107,.18);color:#ffb86b}.twin-checks li.block{border-color:rgba(255,107,107,.5)}.twin-checks li.block i{background:rgba(255,107,107,.2);color:#ff6b6b}.twin-checks span{flex:1;display:grid;gap:3px}.twin-checks b{font-size:12px}.twin-checks small{font-size:11px;color:#9aa8bf;line-height:1.5}.twin-checks em{font-style:normal;font-size:10px;letter-spacing:.1em;color:#8796b0;text-transform:uppercase}
      .twin-propose,.twin-decide{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.twin-propose input,.twin-decide input{flex:1;min-width:150px}.twin-primary:disabled{opacity:.45;cursor:not-allowed}
      .twin-notice-line{font-size:12px;color:#ffd18a;margin:10px 0 0}.twin-proposals{list-style:none;padding:0;margin:14px 0 0;display:grid;gap:10px}.twin-proposal{padding:14px;border-radius:12px;background:#101827;border:1px solid rgba(255,255,255,.08);display:grid;gap:6px}.twin-proposal>div{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.twin-proposal>div small{width:100%;font-size:11px;color:#8796b0}.twin-proposal b{font-size:12px}
      .twin-badge{font-size:9px;letter-spacing:.12em;text-transform:uppercase;padding:3px 8px;border-radius:999px;background:#202b40;color:#d9e1f3}.twin-proposal.approved .twin-badge{background:rgba(85,218,199,.2);color:#55dac7}.twin-proposal.rejected .twin-badge{background:rgba(255,107,107,.2);color:#ff8f8f}
      .twin-warnlist{font-size:11px;color:#ffb86b}.twin-audit{margin:0;padding-left:18px;font-size:11px;color:#9aa8bf;display:grid;gap:3px}.twin-audit b{color:#dfe6f5}
      .twin-band{fill:rgba(139,131,255,.22);stroke:none}
      .twin-table-wrap{overflow-x:auto}.twin-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}.twin-table th,.twin-table td{text-align:left;padding:9px 10px;border-bottom:1px solid rgba(255,255,255,.07);vertical-align:top}.twin-table th{font-size:10px;letter-spacing:.1em;color:#8796b0;text-transform:uppercase}.twin-table tr.sep td{font-size:10px;letter-spacing:.12em;color:#65dcca;text-transform:uppercase;padding-top:16px}
      .twin-flag{display:inline-block;font-size:10px;padding:3px 8px;border-radius:999px;margin:0 4px 4px 0;background:#202b40;color:#c7d0e3}.twin-flag.underestimates,.twin-flag.higher-error{background:rgba(255,107,107,.18);color:#ff9f9f}.twin-flag.overestimates{background:rgba(255,184,107,.18);color:#ffc98f}.twin-flag.ok{background:rgba(85,218,199,.14);color:#7fe4d4}
      @media(max-width:980px){.twin-workspace{grid-template-columns:1fr}.twin-controls{position:static}.twin-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:680px){.twin-header{align-items:flex-start;flex-wrap:wrap}.twin-nav{order:3;width:100%;overflow-x:auto;flex-wrap:nowrap}.twin-status{margin-left:auto}.twin-two-col,.twin-planner-grid{grid-template-columns:1fr}.twin-actions{align-items:flex-start;flex-direction:column}.twin-actions .twin-button-row{width:100%}.twin-footer{flex-direction:column}.twin-legend{font-size:9px}.twin-hero{padding-top:18px}.twin-notice span{min-width:100%}}
    `;
    document.head.appendChild(style);
  }

  function handleRoute() {
    addNavLink();
    if (location.hash.split('/')[1] === 'twin') {
      injectStyles();
      render();
    }
  }

  window.addEventListener('hashchange', function () { window.setTimeout(handleRoute, 0); });
  if (root) {
    var observer = new MutationObserver(function () { addNavLink(); });
    observer.observe(root, { childList: true, subtree: true });
  }
  handleRoute();
})();
