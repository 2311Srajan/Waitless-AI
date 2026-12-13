/*
 * WAITLESS AI 3.0 — Responsible AI toolkit.
 *
 * 1. fairnessAudit: prediction error by cohort (category, city), with flags for
 *    cohorts that are under-served by the model.
 * 2. scenarioEthicsChecks: guardrails a digital-twin scenario must pass before
 *    anyone can propose it.
 * 3. Approval workflow: a proposal needs a second, authorised person to approve
 *    it, and every step is written to an audit trail. Approving a proposal
 *    records a decision only; it never changes a queue, roster or patient record.
 *
 * Pure functions with no DOM access, so they run in the browser and in Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WaitlessResponsibleAI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function round(v) { return Math.round((Number(v) || 0) * 10) / 10; }

  function stats(obs) {
    if (!obs.length) return { n: 0, mae: null, bias: null, within10: null };
    var abs = 0, bias = 0, w = 0;
    obs.forEach(function (o) {
      var e = Number(o.predicted) - Number(o.actual); // positive = we said longer than it was
      abs += Math.abs(e); bias += e; if (Math.abs(e) <= 10) w++;
    });
    return { n: obs.length, mae: round(abs / obs.length), bias: round(bias / obs.length), within10: Math.round(w / obs.length * 100) };
  }

  /**
   * Splits observations into cohorts and flags the ones where the model does
   * worse. Underestimating a wait (negative bias) is treated as the more
   * harmful error: people are told a shorter wait than they actually face.
   */
  function fairnessAudit(observations, locations, options) {
    options = options || {};
    var minN = options.minN || 20;
    var gap = options.disparityMinutes || 5;
    var byId = {};
    (locations || []).forEach(function (l) { byId[l.id] = l; });
    var obs = (observations || []).filter(function (o) {
      return o && Number.isFinite(Number(o.predicted)) && Number.isFinite(Number(o.actual)) && byId[o.loc];
    });
    var overall = stats(obs);
    var simulatedShare = obs.length ? Math.round(obs.filter(function (o) { return o.source === 'simulated'; }).length / obs.length * 100) : 0;

    function cohorts(key, labelOf) {
      var groups = {};
      obs.forEach(function (o) {
        var k = byId[o.loc][key];
        (groups[k] = groups[k] || []).push(o);
      });
      return Object.keys(groups).sort().map(function (k) {
        var s = stats(groups[k]);
        var flags = [];
        if (s.n < minN) flags.push({ id: 'small-sample', text: 'Only ' + s.n + ' observations; too few to judge' });
        if (overall.n && s.mae - overall.mae > gap) flags.push({ id: 'higher-error', text: 'Error is ' + round(s.mae - overall.mae) + ' min above the overall average' });
        if (s.bias < -gap) flags.push({ id: 'underestimates', text: 'Tells people a wait about ' + Math.abs(s.bias) + ' min shorter than it really is' });
        if (s.bias > gap) flags.push({ id: 'overestimates', text: 'Tells people a wait about ' + s.bias + ' min longer than it really is' });
        return Object.assign({ cohort: labelOf ? labelOf(k) : k, key: key }, s, { flags: flags });
      });
    }

    var byCategory = cohorts('category', options.categoryLabel);
    var byCity = cohorts('city');
    var judged = byCategory.concat(byCity).filter(function (c) { return c.n >= minN; });
    var maes = judged.map(function (c) { return c.mae; });
    var flagged = byCategory.concat(byCity).filter(function (c) {
      return c.flags.some(function (f) { return f.id !== 'small-sample'; });
    });

    return {
      overall: overall,
      byCategory: byCategory,
      byCity: byCity,
      maxMaeGap: maes.length ? round(Math.max.apply(null, maes) - Math.min.apply(null, maes)) : null,
      flaggedCohorts: flagged.map(function (c) { return c.cohort; }),
      simulatedSharePct: simulatedShare,
      settings: { minN: minN, disparityMinutes: gap },
      note: simulatedShare > 50
        ? 'Most observations are simulated. Treat this audit as a demonstration of the method until real visits are recorded.'
        : 'Based mostly on recorded visits.'
    };
  }

  /**
   * Guardrails for a digital-twin scenario. A "block" stops the scenario from
   * being proposed; a "warn" must be acknowledged by the approver.
   */
  function scenarioEthicsChecks(location, result, plan, options) {
    options = options || {};
    var maxRun = options.maxLongestFullLoadMinutes || 120;
    var source = options.dataSource || 'Simulated demo queue';
    var m = result.scenario.metrics;
    var checks = [];
    var hospital = location.category === 'hospital';

    checks.push({
      id: 'clinical-boundary', level: 'pass', title: 'No clinical priority change',
      detail: 'The twin only changes capacity and arrival assumptions. It cannot change triage, clinical priority or patient records.'
    });

    if (m.longestFullLoadMinutes > maxRun) {
      checks.push({ id: 'staff-workload', level: 'block', title: 'Unsafe staff workload',
        detail: 'Staff would work ' + m.longestFullLoadMinutes + ' minutes in a row at full load (limit ' + maxRun + '). Add capacity or breaks before proposing this.' });
    } else if (m.longestFullLoadMinutes > maxRun * 0.75) {
      checks.push({ id: 'staff-workload', level: 'warn', title: 'Heavy staff workload',
        detail: 'Longest stretch at full load is ' + m.longestFullLoadMinutes + ' minutes, close to the ' + maxRun + '-minute limit.' });
    } else {
      checks.push({ id: 'staff-workload', level: 'pass', title: 'Staff workload within limit',
        detail: 'Longest stretch at full load: ' + m.longestFullLoadMinutes + ' minutes (limit ' + maxRun + ').' });
    }

    if (Number(plan.arrivalMultiplier) < 1) {
      checks.push({ id: 'arrival-shift', level: 'warn', title: 'Asks people to come at another time',
        detail: hospital
          ? 'Only for non-urgent visits. Never defer anyone with urgent symptoms; clinical staff decide priority. People must be told, and no one is messaged automatically.'
          : 'People must be told in advance and offered a fair alternative slot. No one is messaged automatically.' });
    }

    if (Number(plan.extraCounters) > 0) {
      checks.push({ id: 'staff-availability', level: 'warn', title: 'Needs extra trained staff',
        detail: Number(plan.extraCounters) + ' extra counter(s) for ' + m.extraStaffHours + ' staff-hours. Confirm people are available without overloading another shift.' });
    }

    if (Number(plan.serviceImprovementPct) > 0) {
      checks.push({ id: 'service-assumption', level: 'warn', title: 'Faster service is an assumption',
        detail: 'Assumes ' + plan.serviceImprovementPct + '% faster service. Faster must not mean rushed: validate with the people doing the work.' });
    }

    checks.push({
      id: 'data-provenance', level: /simulated/i.test(source) ? 'warn' : 'pass', title: 'Data source: ' + source,
      detail: /simulated/i.test(source)
        ? 'Inputs are simulated demo data, not a live feed. Validate with real timestamps before acting.'
        : 'Inputs were entered by staff in this browser.'
    });

    var blocked = checks.some(function (c) { return c.level === 'block'; });
    return {
      checks: checks,
      blocked: blocked,
      warnings: checks.filter(function (c) { return c.level === 'warn'; }).length,
      canPropose: !blocked
    };
  }

  /* ---------- Human approval workflow with an audit trail ---------- */

  var APPROVER_ROLES = ['supervisor', 'manager'];
  var ROLES = ['staff', 'supervisor', 'manager'];

  function cleanName(s) { return String(s || '').trim().replace(/\s+/g, ' ').slice(0, 80); }
  function same(a, b) { return cleanName(a).toLowerCase() === cleanName(b).toLowerCase(); }
  function entry(action, by, role, note, at) { return { at: at, action: action, by: by, role: role, note: note || '' }; }

  function createProposal(scenario, ethics, proposer, reason, now) {
    var name = cleanName(proposer && proposer.name);
    var role = proposer && proposer.role;
    if (!name) throw new Error('Proposer name is required');
    if (ROLES.indexOf(role) < 0) throw new Error('Unknown role');
    if (!String(reason || '').trim()) throw new Error('A reason is required');
    if (!ethics || ethics.blocked) throw new Error('This scenario failed a blocking check and cannot be proposed');
    var at = (now || new Date()).toISOString();
    return {
      id: 'P-' + Date.parse(at).toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      status: 'proposed',
      createdAt: at,
      scenario: scenario,
      warnings: ethics.checks.filter(function (c) { return c.level === 'warn'; }).map(function (c) { return c.title; }),
      proposer: { name: name, role: role },
      reason: String(reason).trim().slice(0, 500),
      audit: [entry('proposed', name, role, String(reason).trim().slice(0, 500), at)]
    };
  }

  /** Returns a new proposal; the input is not modified. */
  function decide(proposal, approver, decision, note, now) {
    var name = cleanName(approver && approver.name);
    var role = approver && approver.role;
    if (proposal.status !== 'proposed') throw new Error('This proposal was already ' + proposal.status);
    if (decision !== 'approved' && decision !== 'rejected') throw new Error('Decision must be approved or rejected');
    if (!name) throw new Error('Approver name is required');
    if (APPROVER_ROLES.indexOf(role) < 0) throw new Error('Only a supervisor or manager can decide');
    if (same(name, proposal.proposer.name)) throw new Error('The proposer cannot approve their own proposal (four-eyes rule)');
    if (decision === 'approved' && proposal.warnings.length && !String(note || '').trim()) {
      throw new Error('Approving a scenario with warnings needs a note on how they will be handled');
    }
    var at = (now || new Date()).toISOString();
    var next = JSON.parse(JSON.stringify(proposal));
    next.status = decision;
    next.decidedAt = at;
    next.decidedBy = { name: name, role: role };
    next.audit.push(entry(decision, name, role, String(note || '').trim().slice(0, 500), at));
    return next;
  }

  return {
    fairnessAudit: fairnessAudit,
    scenarioEthicsChecks: scenarioEthicsChecks,
    createProposal: createProposal,
    decide: decide,
    ROLES: ROLES,
    APPROVER_ROLES: APPROVER_ROLES
  };
});
