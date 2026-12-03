/*
 * WAITLESS AI — live demo app (no server needed).
 * Simulated live queues → prediction with a wait range → best time today → virtual token → accuracy.
 */
(function () {
  'use strict';
  var E = window.WaitlessEngine, LOCS = window.WAITLESS_LOCATIONS, CATS = window.WAITLESS_CATEGORIES;
  var AI = window.WaitlessAssistant, CONF = window.WAITLESS_CONFIG || {};
  var KEY = 'waitless.v1';
  var app = document.getElementById('app');
  var rnd = E.rng(Date.now() % 100000);

  /* ---------------- state ---------------- */
  var S = load() || {};
  S.queues = S.queues || {}; S.staff = S.staff || {}; S.obs = S.obs || []; S.speed = S.speed || 1;
  S.simNow = S.simNow && Date.now() - S.savedAt < 10 * 60000 ? S.simNow + (Date.now() - S.savedAt) : Date.now();
  var ui = { q: '', cat: 'all', sort: 'wait', travel: 0, notified: {}, chat: [], asking: false, askLang: 'hi-IN', listening: false };

  /* All places are in India, so the clock always runs on IST, whatever the device time zone. */
  var IST = 330 * 60000;
  function istParts(ms) { var d = new Date(ms + IST); return { hour: d.getUTCHours(), minute: d.getUTCMinutes(), day: d.getUTCDay() }; }
  function now() { var p = istParts(S.simNow); p.date = new Date(S.simNow); return p; }
  /* Demo clock: if most places are closed right now (evening, night or Sunday), jump the
     simulation to the next working day at 11 am IST so the demo is never empty. Clearly labelled. */
  (function demoClock() {
    if (S.demoClock && Date.now() - (S.savedAt || 0) < 10 * 60000) return;
    var p = istParts(S.simNow), open = LOCS.filter(function (l) { return E.isOpen(l, p.hour); }).length;
    if (p.day !== 0 && open >= LOCS.length / 2) { S.demoClock = false; return; }
    var d = new Date(S.simNow + IST); d.setUTCHours(11, p.minute, 0, 0);
    if (p.hour >= 11 || p.day === 0) d.setUTCDate(d.getUTCDate() + 1);
    while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
    S.simNow = d.getTime() - IST; S.demoClock = true; S.queues = {};
  })();
  function clockLabel() {
    var n = now();
    return S.demoClock ? 'DEMO · ' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n.day] + ' ' + fmtTime(n.date) : 'LIVE · ' + fmtTime(n.date);
  }
  function loc(id) { for (var i = 0; i < LOCS.length; i++) if (LOCS[i].id === id) return LOCS[i]; return null; }
  function queueOf(l) { return S.queues[l.id]; }

  function init() {
    var n = now();
    LOCS.forEach(function (l) {
      if (S.queues[l.id] == null || !S.savedAt || Date.now() - S.savedAt > 10 * 60000) {
        var base = E.typicalQueue(l, n.hour, n.day);
        S.queues[l.id] = Math.max(0, Math.round(base * (0.8 + rnd() * 0.4)));
      }
    });
    if (!S.obs.length) S.obs = backtest();
    save();
  }
  /* Simulation backtest: predicted vs simulated actual waits (clearly labelled as simulated) */
  function backtest() {
    var r = E.rng(2026), obs = [];
    for (var i = 0; i < 60; i++) {
      var l = LOCS[i % LOCS.length], ahead = Math.floor(r() * 40);
      var pred = E.predict(l, ahead, { hour: l.open + 1, minute: 0, day: 2 }, 0).waitP50;
      var scale = l.avgServiceMin / l.counters, actual = 0;
      for (var k = 0; k < ahead; k++) actual += -Math.log(1 - r()) * scale;
      obs.push({ loc: l.id, predicted: pred, actual: Math.round(actual), source: 'simulated' });
    }
    return obs;
  }
  function save() { S.savedAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }

  /* ---------------- live simulation ---------------- */
  var TICK = 2000;
  setInterval(function () {
    var dtMin = (TICK / 60000) * S.speed;
    S.simNow += TICK * S.speed;
    var n = now();
    LOCS.forEach(function (l) {
      var before = S.queues[l.id];
      S.queues[l.id] = E.step(l, before, n.hour, n.day, dtMin, rnd);
      if (S.token && S.token.loc === l.id) advanceToken(l, before, dtMin);
    });
    save();
    liveRefresh();
  }, TICK);

  function advanceToken(l, before, dtMin) {
    var t = S.token; if (t.done) return;
    var served = E.serviceRate(l) * dtMin;
    t.positionF = Math.max(0, t.positionF - served * (0.7 + rnd() * 0.6));
    t.position = Math.ceil(t.positionF);
    if (t.position <= 3 && !ui.notified.near) { ui.notified.near = true; notify('Almost your turn', l.name + ': ' + (t.position || 'you are') + ' ahead of you. Please be near the counter.'); }
    if (t.positionF <= 0) {
      t.done = true; t.doneAt = S.simNow;
      var actual = Math.round((S.simNow - t.joinedAt) / 60000);
      S.obs.push({ loc: l.id, predicted: t.predicted, actual: actual, source: 'token' });
      notify('It’s your turn!', 'Token ' + t.number + ' at ' + l.name + '. Waited ' + actual + ' min (predicted ' + t.predicted + ').');
      if (location.hash.indexOf('token') < 0) toast('Token ' + t.number + ': it’s your turn!', 'ok');
    }
  }

  function notify(title, body) {
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) { }
    if ('Notification' in window && Notification.permission === 'granted') { try { new Notification(title, { body: body, icon: 'icon.svg' }); } catch (e) { } }
    toast(title + ' — ' + body, 'ok');
  }

  /* ---------------- helpers ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtTime(d) { return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }); }
  function mins(m) { m = Math.round(m); if (m < 60) return m + ' min'; return Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : ''); }
  function crowdClass(c) { return c === 'Low' ? 'low' : c === 'Moderate' ? 'mid' : 'high'; }
  function trendIcon(t) { return t === 'Increasing' ? '↗' : t === 'Decreasing' ? '↘' : '→'; }
  var toastT;
  function toast(msg, kind) { var t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast show ' + (kind || ''); clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast'; }, 3600); }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  function predictFor(l, travel) { return E.predict(l, queueOf(l), now(), travel || 0); }
  function updatedLabel(l) {
    var s = S.staff[l.id];
    if (!s) return 'Simulated live queue';
    var m = Math.round((S.simNow - s) / 60000);
    return 'Staff update ' + (m < 1 ? 'just now' : m + ' min ago');
  }

  /* ---------------- shell ---------------- */
  function shell(body, active) {
    var t = S.token && !S.token.cancelled ? S.token : null, l = t && loc(t.loc);
    return '<header class="nav"><a class="brand" href="#/"><span class="mark">W</span><span><b>WAITLESS</b><i>AI</i></span></a>' +
      '<nav><a class="' + (active === 'home' ? 'on' : '') + '" href="#/">Explore</a><a class="ask-link ' + (active === 'ask' ? 'on' : '') + '" href="#/ask">✦ Ask AI</a><a class="' + (active === 'insights' ? 'on' : '') + '" href="#/insights">Accuracy</a><a class="' + (active === 'staff' ? 'on' : '') + '" href="#/staff">Staff</a><a class="nav-load ' + (active === 'load' ? 'on' : '') + '" href="#/load">Load test</a></nav>' +
      '<span class="live"><i></i>' + esc(clockLabel()) + '</span></header>' +
      (t ? '<a class="token-pill ' + (t.done ? 'done' : '') + '" href="#/token"><b>Token ' + t.number + '</b> · ' + esc(l.name) + ' · ' + (t.done ? 'Your turn!' : t.position + ' ahead') + ' →</a>' : '') +
      '<main>' + body + '</main>' +
      '<footer><span><b>WAITLESS AI</b> · Real-time queue intelligence · <a href="#/load">⚡ Live load test</a> · <a href="#/ask">✦ Ask AI</a></span><span>Demo: queues are simulated from typical demand patterns, not live data from these places.</span></footer>';
  }

  /* ---------------- views ---------------- */
  var V = {};
  V.home = function () {
    var q = ui.q.toLowerCase();
    var list = LOCS.filter(function (l) {
      return (ui.cat === 'all' || l.category === ui.cat) && (!q || (l.name + ' ' + l.unit + ' ' + l.city + ' ' + CATS[l.category].label).toLowerCase().indexOf(q) >= 0);
    }).map(function (l) { return { l: l, p: predictFor(l) }; });
    if (ui.sort === 'wait') list.sort(function (a, b) { return (a.p.open ? a.p.waitP50 : 9999) - (b.p.open ? b.p.waitP50 : 9999); });
    var h = '<section class="hero"><span class="badge">✦ AI-POWERED QUEUE INTELLIGENCE</span><h1>Know the wait.<br><span>Before you go.</span></h1>' +
      '<p>Live wait estimates with a realistic range, the best time to visit today, and a virtual token, for hospitals, government offices, banks and labs.</p>' +
      '<div class="search"><span>⌕</span><input id="q" placeholder="Search hospital, office, bank, lab or city…" value="' + esc(ui.q) + '" autocomplete="off"></div>' +
      '<a class="ask-cta" href="#/ask"><span class="spark">✦</span><span><b>Ask AI in Hindi or English</b><small>“AIIMS mein abhi kitna wait hai?” · “पासपोर्ट ऑफिस कब जाऊं?”</small></span><em>🎤</em></a>' +
      '<div class="chips">' + [['all', 'All']].concat(Object.keys(CATS).map(function (k) { return [k, CATS[k].icon + ' ' + CATS[k].label]; })).map(function (c) {
        return '<button class="chip ' + (ui.cat === c[0] ? 'on' : '') + '" data-act="cat" data-v="' + c[0] + '">' + esc(c[1]) + '</button>';
      }).join('') + '</div></section>' +
      '<div class="demo-note">ⓘ Demo mode: queues are simulated from typical demand at these places, not live feeds.' + (S.demoClock ? ' Most places are closed right now, so the demo clock is set to the next working day, 11 am IST.' : '') + ' Staff updates on the Staff tab change the numbers instantly.</div>' +
      '<div class="list-head"><span>' + list.length + ' places</span><button class="link" data-act="sort">' + (ui.sort === 'wait' ? 'Sorted by shortest wait' : 'Default order') + ' ⇅</button></div>' +
      '<section class="grid" id="grid">' + list.map(cardHtml).join('') + '</section>';
    return shell(h, 'home');
  };
  function cardHtml(x) {
    var l = x.l, p = x.p, c = CATS[l.category];
    return '<a class="place" href="#/place/' + l.id + '" data-live="' + l.id + '"><div class="place-top"><span class="cat ' + l.category + '">' + c.icon + '</span><div><h3>' + esc(l.name) + '</h3><small>' + esc(l.unit + ' · ' + l.city) + '</small></div></div>' +
      (p.open ? '<div class="place-wait"><b>' + p.waitP50 + '</b><span>min</span><em>' + p.waitLow + '–' + p.waitHigh + ' range</em></div>' +
        '<div class="place-meta"><span class="pill ' + crowdClass(p.crowd) + '">' + p.crowd + '</span><span>' + Math.round(queueOf(l)) + ' in queue</span><span>' + trendIcon(p.trend) + ' ' + p.trend + '</span></div>'
        : '<div class="place-wait closed"><b>Closed</b><em>Opens ' + E.fmtHour(l.open) + '</em></div><div class="place-meta"><span>Open ' + E.fmtHour(l.open) + '–' + E.fmtHour(l.close) + '</span></div>') + '</a>';
  }

  V.place = function (args) {
    var l = loc(args[0]); if (!l) return shell('<p class="empty">Place not found.</p>');
    var p = predictFor(l, ui.travel), n = now(), c = CATS[l.category];
    var bt = E.bestTimeToday(l, queueOf(l), n);
    var alts = LOCS.filter(function (o) { return o.category === l.category && o.id !== l.id; }).map(function (o) { return { l: o, p: predictFor(o) }; })
      .filter(function (x) { return x.p.open; })
      .sort(function (a, b) { return ((a.l.city === l.city ? 0 : 1) - (b.l.city === l.city ? 0 : 1)) || (a.p.waitP50 - b.p.waitP50); }).slice(0, 3);
    var h = '<a class="back" href="#/">← All places</a>' +
      '<section class="detail-head"><span class="cat big ' + l.category + '">' + c.icon + '</span><div><h1>' + esc(l.name) + '</h1><p>' + esc(l.unit + ' · ' + l.city) + ' · Open ' + E.fmtHour(l.open) + '–' + E.fmtHour(l.close) + '</p><small class="src">● ' + esc(updatedLabel(l)) + '</small></div></section>' +
      '<section class="detail-grid">' +
      '<div class="panel wait-panel" id="waitPanel">' + waitPanel(l, p) + '</div>' +
      '<div class="panel"><h3>When will you reach?</h3><div class="seg">' + [0, 15, 30, 60, 120].map(function (m) {
        return '<button class="' + (ui.travel === m ? 'on' : '') + '" data-act="travel" data-v="' + m + '">' + (m === 0 ? 'Now' : m < 60 ? 'In ' + m + ' min' : 'In ' + m / 60 + ' h') + '</button>';
      }).join('') + '</div><p class="muted small">The forecast accounts for how the queue grows or shrinks before you get there.</p>' +
      '<div class="actions"><button class="btn primary" data-act="join" data-id="' + l.id + '"' + (p.open ? '' : ' disabled') + '>🎫 Get virtual token</button>' +
      '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(shareLink(l, p, bt)) + '">Share on WhatsApp</a></div></div>' +
      '<div class="panel wide"><div class="panel-h"><h3>Best time to visit today</h3>' + (bt.best ? '<span class="pill low">Best: ' + E.fmtHour(bt.best.hour) + ' · ~' + bt.best.wait + ' min</span>' : '') + '</div>' + hourChart(bt, n) + '</div>' +
      '<div class="panel"><h3>Live queue</h3><div class="stats"><div><b id="liveQ">' + Math.round(queueOf(l)) + '</b><span>people waiting</span></div><div><b>' + l.counters + '</b><span>counters open</span></div><div><b>' + l.avgServiceMin + '</b><span>min per person</span></div><div><b>' + Math.round(E.serviceRate(l) * 60) + '</b><span>served / hour</span></div></div></div>' +
      '<div class="panel"><h3>Alternatives</h3><p class="muted small">Same city first, then other cities.</p>' + (alts.length ? alts.map(function (x) {
        var save = p.waitP50 - x.p.waitP50;
        return '<a class="alt" href="#/place/' + x.l.id + '"><div><b>' + esc(x.l.name) + '</b><small>' + esc(x.l.unit + ' · ' + x.l.city) + '</small></div><span class="pill ' + crowdClass(x.p.crowd) + '">' + x.p.waitP50 + ' min</span>' + (save > 5 ? '<em>save ' + save + ' min</em>' : '') + '</a>';
      }).join('') : '<p class="muted">No other open places in this category right now.</p>') + '</div>' +
      '</section>';
    return shell(h, 'home');
  };
  function waitPanel(l, p) {
    return '<span class="eyebrow">' + (ui.travel ? 'ESTIMATED WAIT IF YOU ARRIVE IN ' + ui.travel + ' MIN' : 'ESTIMATED WAIT NOW') + '</span>' +
      (p.open ? '<div class="big-wait"><b>' + p.waitP50 + '</b><span>min</span></div><div class="range">' + rangeBar(p) + '<small>Likely ' + p.waitLow + '–' + p.waitHigh + ' min (80% range) · ' + p.aheadAtArrival + ' people ahead</small></div>'
        : '<div class="big-wait"><b>Closed</b></div>') +
      '<div class="tags"><span class="pill ' + crowdClass(p.crowd) + '">' + p.crowd + ' crowd</span><span class="pill">' + trendIcon(p.trend) + ' ' + p.trend + '</span></div>' +
      '<div class="reco">✦ ' + esc(p.recommendation) + '</div>';
  }
  function rangeBar(p) {
    var max = Math.max(10, p.waitHigh * 1.25);
    function pc(v) { return (Math.max(0, Math.min(max, v)) / max * 100).toFixed(1) + '%'; }
    return '<div class="range-bar"><i class="band" style="left:' + pc(p.waitLow) + ';width:calc(' + pc(p.waitHigh) + ' - ' + pc(p.waitLow) + ')"></i><i class="mark" style="left:' + pc(p.waitP50) + '"></i></div>';
  }
  function hourChart(bt, n) {
    var max = Math.max.apply(null, bt.hours.map(function (x) { return x.wait; }).concat([10]));
    return '<div class="bars">' + bt.hours.map(function (x) {
      var cls = x.past ? 'past' : bt.best && x.hour === bt.best.hour ? 'best' : x.hour === n.hour ? 'now' : '';
      return '<div class="bar ' + cls + '"><span class="bv">' + (x.past ? '' : x.wait) + '</span><i style="height:' + Math.max(4, x.wait / max * 100) + '%"></i><span class="bl">' + E.fmtHour(x.hour).replace(' ', '') + '</span></div>';
    }).join('') + '</div><p class="muted small">Minutes of waiting expected around the middle of each hour. Grey bars are hours already past (typical values).</p>';
  }
  function shareLink(l, p, bt) {
    var msg = l.name + ' (' + l.unit + ', ' + l.city + '): ' + (p.open ? 'about ' + p.waitP50 + ' min wait now (likely ' + p.waitLow + '–' + p.waitHigh + ').' : 'closed now.') +
      (bt.best ? ' Best time today: ' + E.fmtHour(bt.best.hour) + '.' : '') + ' — WAITLESS AI ' + location.href.split('#')[0];
    return 'https://wa.me/?text=' + encodeURIComponent(msg);
  }

  V.token = function () {
    var t = S.token;
    if (!t) return shell('<section class="empty"><h2>No active token</h2><p>Open a place and tap “Get virtual token”.</p><a class="btn primary" href="#/">Explore places</a></section>');
    var l = loc(t.loc);
    var pctDone = t.startPos ? Math.round((1 - t.positionF / t.startPos) * 100) : 100;
    var etaMin = Math.round(t.positionF * l.avgServiceMin / l.counters);
    var h = '<a class="back" href="#/place/' + l.id + '">← ' + esc(l.name) + '</a><section class="token-card ' + (t.done ? 'done' : '') + '">' +
      '<span class="eyebrow">VIRTUAL TOKEN · ' + esc(l.name.toUpperCase()) + '</span><div class="token-no">' + t.number + '</div>' +
      ring(pctDone, t.done ? '✓' : t.position, t.done ? 'your turn' : 'ahead of you') +
      (t.done ? '<h2>It’s your turn!</h2><p>Please go to the counter. You waited <b>' + Math.round((t.doneAt - t.joinedAt) / 60000) + ' min</b>; we predicted <b>' + t.predicted + ' min</b>. This visit was added to the accuracy report.</p>'
        : '<h2>~' + etaMin + ' min to go</h2><p>Joined at ' + esc(fmtTime(new Date(t.joinedAt))) + ' · predicted ' + t.predicted + ' min. We will alert you when 3 people are left.</p>') +
      '<div class="speed"><span>Demo speed</span><div class="seg small">' + [1, 10, 60].map(function (s) { return '<button class="' + (S.speed === s ? 'on' : '') + '" data-act="speed" data-v="' + s + '">' + s + '×</button>'; }).join('') + '</div></div>' +
      '<div class="actions">' + ('Notification' in window && Notification.permission !== 'granted' ? '<button class="btn ghost" data-act="notif">🔔 Turn on alerts</button>' : '') +
      '<button class="btn ghost" data-act="cancel">' + (t.done ? 'Close token' : 'Leave queue') + '</button></div></section>';
    return shell(h);
  };
  function ring(pct, big, small) {
    var r = 70, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return '<svg class="ring" viewBox="0 0 180 180" aria-label="' + pct + '% done"><circle cx="90" cy="90" r="' + r + '" class="ring-bg"/><circle cx="90" cy="90" r="' + r + '" class="ring-fg" stroke-dasharray="' + c + '" stroke-dashoffset="' + off + '"/>' +
      '<text x="90" y="92" class="ring-big">' + big + '</text><text x="90" y="118" class="ring-small">' + small + '</text></svg>';
  }

  /* ---------------- Ask AI ---------------- */
  var EXAMPLES = ['AIIMS mein abhi kitna wait hai?', 'पासपोर्ट ऑफिस कब जाऊं?', 'Shortest wait hospital in Indore', 'Kal RTO kab jaun?', 'Bhopal mein sabse kam wait kahan hai?', 'How does Waitless AI protect patient privacy?', 'Is it ethical to use AI for hospital queues?'];
  function snapshot() {
    var n = now();
    return { now: n, rows: LOCS.map(function (l) {
      var q = queueOf(l), staffTime = S.staff[l.id] || null;
      return { l: l, q: q, p: E.predict(l, q, n, 0), bt: E.bestTimeToday(l, q, n),
        source: staffTime ? 'staff' : 'simulated',
        updatedAt: staffTime ? new Date(staffTime).toISOString() : null };
    }) };
  }
  function miniCard(id) {
    var l = loc(id); if (!l) return '';
    var p = predictFor(l);
    return '<a class="mini" href="#/place/' + l.id + '"><span class="cat ' + l.category + '">' + CATS[l.category].icon + '</span><div><b>' + esc(l.name) + '</b><small>' + esc(l.unit + ' · ' + l.city) + '</small></div>' +
      (p.open ? '<span class="pill ' + crowdClass(p.crowd) + '">' + p.waitP50 + ' min</span>' : '<span class="pill">Closed</span>') + '</a>';
  }
  V.ask = function () {
    var micOk = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    var log = ui.chat.map(function (m, i) {
      if (m.role === 'user') return '<div class="msg user"><p>' + esc(m.text) + '</p></div>';
      return '<div class="msg bot"><p>' + esc(m.text) + '</p>' + (m.placeIds || []).map(miniCard).join('') +
        '<div class="msg-foot"><span class="src-tag ' + (m.ai ? 'ai' : 'off') + '">' + (m.agentic ? '✦ Agentic Gemini · ' + (m.toolsUsed || []).length + ' tools used' : m.ai ? '✦ Gemini AI · grounded in queue estimates' : '⚡ Offline answer · same queue estimates') + '</span>' +
        ('speechSynthesis' in window ? '<button class="link" data-act="speak" data-i="' + i + '">🔊 Listen</button>' : '') + '</div></div>';
    }).join('');
    var h = '<section class="hero small"><span class="badge">✦ GENERATIVE + AGENTIC AI</span><h1>Ask about any <span>queue</span></h1><p>Ask in Hindi, Hinglish or English. The agent can look up queue status, compare locations, forecast arrival, and explain privacy, fairness, data provenance and human oversight.</p></section>' +
      '<section class="chat panel">' +
      (ui.chat.length ? '<div class="log" id="log">' + log + (ui.asking ? '<div class="msg bot typing"><p><i></i><i></i><i></i></p></div>' : '') + '</div>'
        : '<div class="examples"><p class="muted small">Try one of these:</p>' + EXAMPLES.map(function (q) { return '<button class="chip" data-act="example" data-v="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div>') +
      '<form class="ask-bar" data-act="askForm">' +
      (micOk ? '<button type="button" class="mic ' + (ui.listening ? 'on' : '') + '" data-act="mic" aria-label="Speak your question">' + (ui.listening ? '■' : '🎤') + '</button>' : '') +
      '<input id="askQ" placeholder="' + (ui.listening ? 'Listening…' : 'e.g. Hamidia mein kitni bheed hai?') + '" autocomplete="off" maxlength="300">' +
      '<button class="btn primary" type="submit"' + (ui.asking ? ' disabled' : '') + '>Ask</button></form>' +
      (micOk ? '<div class="mic-lang"><span class="muted small">Voice language</span><div class="seg small">' + [['hi-IN', 'हिंदी / Hinglish'], ['en-IN', 'English']].map(function (x) { return '<button type="button" class="' + (ui.askLang === x[0] ? 'on' : '') + '" data-act="askLang" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' : '') +
      '</section>' +
      '<p class="muted small center">The assistant explains the queue model\'s numbers; it does not see any personal data. Demo queues are simulated.</p>';
    return shell(h, 'ask');
  };
  function askQuestion(q) {
    q = String(q || '').trim(); if (!q || ui.asking) return;
    ui.chat.push({ role: 'user', text: q }); ui.asking = true; render(); scrollLog();
    var snap = snapshot();
    AI.ask(q, snap.rows, snap.now, CONF.aiProxyUrl).then(function (r) {
      ui.chat.push({ role: 'bot', text: r.answer, placeIds: r.placeIds, ai: r.ai, agentic: r.agentic, toolsUsed: r.toolsUsed || [], lang: r.lang });
      ui.asking = false; if (route().name === 'ask') { render(); scrollLog(); }
    });
  }
  function scrollLog() { var l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; var i = document.getElementById('askQ'); if (i && !('ontouchstart' in window)) i.focus(); }
  var recog = null;
  function toggleMic() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return;
    if (recog) { try { recog.stop(); } catch (e) { } return; }
    recog = new SR(); recog.lang = ui.askLang; recog.interimResults = true; recog.maxAlternatives = 1;
    var finalText = '';
    recog.onresult = function (e) {
      var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      finalText = t; var inp = document.getElementById('askQ'); if (inp) inp.value = t;
    };
    recog.onerror = function (e) { toast(e.error === 'not-allowed' ? 'Microphone permission is blocked. Allow it in the browser settings.' : 'Could not hear that. Please try again or type.', 'warn'); };
    recog.onend = function () { recog = null; ui.listening = false; render(); if (finalText.trim()) askQuestion(finalText); };
    ui.listening = true; render();
    try { recog.start(); } catch (e) { recog = null; ui.listening = false; render(); }
  }
  function speak(i) {
    var m = ui.chat[i]; if (!m || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(m.text); u.lang = m.lang === 'en' ? 'en-IN' : 'hi-IN'; u.rate = 0.95;
    speechSynthesis.speak(u);
  }

  /* ---------------- Live load test ---------------- */
  /* Recorded k6 run against the Spring Boot backend (load-test.js, raw data in load-test-raw.json) */
  var K6 = { date: '20 Oct 2026', endpoint: 'GET /api/v1/locations', vus: 10, duration: '40 s', reqs: 221, failed: 0, avg: 4.83, p50: 4.09, p95: 8.58, p99: 19.59, max: 68.91 };
  var LT = { running: false, done: false, maxVU: 4, dur: 20, workers: [], all: [], errors: 0, sec: [], t0: 0, timer: null };
  function pct(sorted, p) { if (!sorted.length) return 0; return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]; }
  function fmtMs(v) { return v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v); }
  function targetVU(t) { // k6-style stages: ramp up, hold, ramp down
    var f = t / LT.dur, m = LT.maxVU, half = Math.max(1, Math.ceil(m / 2));
    if (f < 0.2) return 1; if (f < 0.4) return half; if (f < 0.8) return m; if (f < 1) return half; return 0;
  }
  function ltStats() {
    var s = LT.all.slice().sort(function (a, b) { return a - b; }), sum = 0; for (var i = 0; i < s.length; i++) sum += s[i];
    var elapsed = Math.max(0.001, ((LT.done ? LT.endAt : performance.now()) - LT.t0) / 1000);
    var cur = LT.sec.length ? LT.sec[LT.sec.length - 1] : null, last = LT.sec.length > 1 ? LT.sec[LT.sec.length - 2] : cur;
    return { n: s.length, avg: s.length ? sum / s.length : 0, p50: pct(s, .5), p95: pct(s, .95), p99: pct(s, .99), max: s.length ? s[s.length - 1] : 0,
      rps: Math.round(s.length / elapsed), curRps: last ? last.n : 0, vus: LT.workers.length, elapsed: elapsed };
  }
  function ltStart() {
    if (LT.running || typeof Worker === 'undefined') { if (typeof Worker === 'undefined') toast('This browser cannot run background threads for the test.', 'warn'); return; }
    LT.running = true; LT.done = false; LT.all = []; LT.errors = 0; LT.sec = []; LT.t0 = performance.now();
    LT.cur = { n: 0, lat: [], vus: 0 };
    LT.timer = setInterval(ltTick, 250); ltTick(); render();
  }
  function ltSpawn() {
    var w = new Worker('js/loadworker.js?v=6');
    w.onmessage = function (e) {
      var d = e.data; if (!d || d.done) return;
      for (var i = 0; i < d.lat.length; i++) { LT.all.push(d.lat[i]); LT.cur.lat.push(d.lat[i]); }
      LT.cur.n += d.lat.length; LT.errors += d.errors;
    };
    w.onerror = function () { LT.errors++; };
    w.postMessage({ cmd: 'start', seed: 1000 + LT.workers.length * 7919 + Math.floor(Math.random() * 1e6) });
    LT.workers.push(w);
  }
  function ltTick() {
    var t = (performance.now() - LT.t0) / 1000, want = LT.running ? targetVU(t) : 0;
    while (LT.workers.length < want) ltSpawn();
    while (LT.workers.length > want) { var w = LT.workers.pop(); w.postMessage({ cmd: 'stop' }); w.terminate(); }
    var secIdx = Math.floor(t);
    if (secIdx > LT.sec.length - 1 || !LT.sec.length) {
      if (LT.sec.length) { var c = LT.sec[LT.sec.length - 1]; c.lat.sort(function (a, b) { return a - b; }); c.p95 = pct(c.lat, .95); c.lat = null; }
      LT.cur = { n: 0, lat: [], vus: LT.workers.length }; LT.sec.push(LT.cur);
    }
    LT.cur.vus = Math.max(LT.cur.vus, LT.workers.length);
    if (t >= LT.dur && LT.running) ltStop();
    if (route().name === 'load') ltPaint();
  }
  function ltStop() {
    LT.running = false; LT.done = true; LT.endAt = performance.now();
    LT.workers.forEach(function (w) { w.postMessage({ cmd: 'stop' }); w.terminate(); }); LT.workers = [];
    clearInterval(LT.timer);
    var c = LT.sec[LT.sec.length - 1]; if (c && c.lat) { c.lat.sort(function (a, b) { return a - b; }); c.p95 = pct(c.lat, .95); c.lat = null; }
    if (route().name === 'load') render();
  }
  function ltChart() {
    var data = LT.sec.filter(function (x) { return x.lat === null || x === LT.sec[LT.sec.length - 1]; });
    var W = 640, H = 200, n = Math.max(LT.dur, data.length), maxR = Math.max(10, Math.max.apply(null, data.map(function (x) { return x.n; }).concat([0])));
    var maxV = LT.maxVU, bw = (W - 40) / n;
    var bars = data.map(function (x, i) { var h = x.vus / maxV * (H - 40); return '<rect x="' + (30 + i * bw + 1) + '" y="' + (H - 20 - h) + '" width="' + Math.max(1, bw - 2) + '" height="' + h + '" class="vu"/>'; }).join('');
    var pts = data.map(function (x, i) { return (30 + i * bw + bw / 2).toFixed(1) + ',' + (H - 20 - x.n / maxR * (H - 40)).toFixed(1); }).join(' ');
    return '<svg class="lt-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + bars +
      '<line x1="30" y1="' + (H - 20) + '" x2="' + (W - 10) + '" y2="' + (H - 20) + '" class="axis"/>' +
      (data.length > 1 ? '<polyline points="' + pts + '" class="rps"/>' : '') +
      '<text x="32" y="14" class="lbl">' + maxR.toLocaleString('en-IN') + ' req/s</text><text x="' + (W - 12) + '" y="' + (H - 4) + '" class="lbl end">' + n + ' s</text></svg>' +
      '<div class="legend"><span><i class="l-rps"></i>Requests per second</span><span><i class="l-vu"></i>Virtual users (max ' + maxV + ')</span></div>';
  }
  function ltBody() {
    var st = ltStats(), pass = st.p95 < 45 && LT.errors === 0;
    var status = LT.running ? '<span class="pill mid">● Running · ' + Math.min(LT.dur, Math.floor(st.elapsed)) + ' / ' + LT.dur + ' s</span>'
      : LT.done ? '<span class="pill ' + (pass ? 'low' : 'high') + '">' + (pass ? '✓ Passed' : '✗ Failed') + ' · p95 &lt; 45 ms' + (LT.errors ? ', ' + LT.errors + ' errors' : '') + '</span>' : '<span class="pill">Ready</span>';
    return '<div class="panel-h"><h3>Live test on this device</h3>' + status + '</div>' +
      '<section class="kpis lt">' +
      '<div><b>' + st.vus + '</b><span>virtual users now</span></div>' +
      '<div><b>' + st.n.toLocaleString('en-IN') + '</b><span>requests</span></div>' +
      '<div><b>' + (LT.running ? st.curRps : st.rps).toLocaleString('en-IN') + '</b><span>' + (LT.running ? 'req/s (last second)' : 'req/s average') + '</span></div>' +
      '<div><b>' + fmtMs(st.p50) + ' ms</b><span>p50 latency</span></div>' +
      '<div><b>' + fmtMs(st.p95) + ' ms</b><span>p95 latency</span></div>' +
      '<div><b>' + fmtMs(st.p99) + ' ms</b><span>p99 latency</span></div>' +
      '<div><b>' + LT.errors + '</b><span>errors</span></div>' +
      '<div><b>' + fmtMs(st.max) + ' ms</b><span>slowest</span></div></section>' + ltChart();
  }
  function ltPaint() { var el = document.getElementById('ltLive'); if (el) el.innerHTML = ltBody(); }
  function ltDownload() {
    var st = ltStats();
    var out = { test: 'WAITLESS AI live load test (in-browser prediction engine)', when: new Date().toISOString(), device: navigator.userAgent, maxVirtualUsers: LT.maxVU, durationSec: LT.dur,
      stages: 'ramp 1 -> ' + Math.ceil(LT.maxVU / 2) + ' -> ' + LT.maxVU + ' -> hold -> ' + Math.ceil(LT.maxVU / 2), requests: st.n, errors: LT.errors, reqPerSecAvg: st.rps,
      latencyMs: { avg: +st.avg.toFixed(3), p50: +st.p50.toFixed(3), p95: +st.p95.toFixed(3), p99: +st.p99.toFixed(3), max: +st.max.toFixed(3) }, threshold: 'p95 < 45 ms', passed: st.p95 < 45 && LT.errors === 0,
      perSecond: LT.sec.map(function (x, i) { return { second: i + 1, requests: x.n, virtualUsers: x.vus, p95Ms: x.p95 != null ? +x.p95.toFixed(3) : null }; }) };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = 'waitless-load-test.json'; document.body.appendChild(a); a.click(); a.remove();
  }
  V.load = function () {
    var h = '<section class="hero small"><span class="badge">⚡ LIVE LOAD TEST</span><h1>Can it handle a <span>rush?</span></h1><p>Run a real load test right here. Virtual users, each on its own thread, send prediction requests back-to-back to the same queue model the app uses, ramping up and down like a k6 test.</p></section>' +
      '<section class="panel lt-controls"><div class="row-ctl"><div><span class="muted small">Max virtual users</span><div class="seg small">' + [2, 4, 8, 16].map(function (v) { return '<button class="' + (LT.maxVU === v ? 'on' : '') + '" data-act="ltVU" data-v="' + v + '"' + (LT.running ? ' disabled' : '') + '>' + v + '</button>'; }).join('') + '</div></div>' +
      '<div><span class="muted small">Duration</span><div class="seg small">' + [10, 20, 30].map(function (v) { return '<button class="' + (LT.dur === v ? 'on' : '') + '" data-act="ltDur" data-v="' + v + '"' + (LT.running ? ' disabled' : '') + '>' + v + ' s</button>'; }).join('') + '</div></div>' +
      '<div class="ctl-btns">' + (LT.running ? '<button class="btn ghost" data-act="ltStop">■ Stop</button>' : '<button class="btn primary" data-act="ltStart">▶ ' + (LT.done ? 'Run again' : 'Start load test') + '</button>') +
      (LT.done ? '<button class="btn ghost" data-act="ltDl">⬇ Results (JSON)</button>' : '') + '</div></div>' +
      '<p class="muted small">Stages: 1 user → ' + Math.ceil(LT.maxVU / 2) + ' → ' + LT.maxVU + ' (hold) → ' + Math.ceil(LT.maxVU / 2) + '. One request = a full prediction: 400-run Monte Carlo wait range plus the arrival-time forecast. This device has ' + (navigator.hardwareConcurrency || '?') + ' CPU threads.</p></section>' +
      '<section class="panel" id="ltLive">' + ltBody() + '</section>' +
      '<section class="panel"><div class="panel-h"><h3>Backend API (Spring Boot) · recorded k6 run</h3><span class="pill low">✓ 0 failed</span></div>' +
      '<section class="kpis lt"><div><b>' + K6.vus + '</b><span>virtual users</span></div><div><b>' + K6.reqs + '</b><span>requests in ' + K6.duration + '</span></div><div><b>' + K6.p50 + ' ms</b><span>p50 latency</span></div><div><b>' + K6.p95 + ' ms</b><span>p95 latency</span></div><div><b>' + K6.p99 + ' ms</b><span>p99 latency</span></div><div><b>' + K6.max + ' ms</b><span>slowest</span></div></section>' +
      '<p class="muted small">' + K6.endpoint + ' on ' + K6.date + ', threshold p95 &lt; 45 ms: passed. Script: <code>load-test.js</code> (run with <code>k6 run load-test.js</code>), raw output: <code>load-test-raw.json</code>.</p></section>';
    return shell(h, 'load');
  };

  V.insights = function () {
    var a = E.accuracy(S.obs), sim = S.obs.filter(function (o) { return o.source === 'simulated'; }).length, real = S.obs.length - sim;
    var max = Math.max.apply(null, S.obs.map(function (o) { return Math.max(o.predicted, o.actual); }).concat([30]));
    var dots = S.obs.map(function (o) { return '<circle cx="' + (30 + o.predicted / max * 300) + '" cy="' + (310 - o.actual / max * 280) + '" r="4" class="' + o.source + '"/>'; }).join('');
    var h = '<section class="hero small"><span class="badge">MODEL ACCURACY</span><h1>How good are the <span>predictions?</span></h1><p>Every finished token compares what we predicted with how long the wait really took.</p></section>' +
      '<section class="kpis"><div><b>' + a.mae + ' min</b><span>average error (MAE)</span></div><div><b>' + a.within10 + '%</b><span>within ±10 min</span></div><div><b>' + (a.bias > 0 ? '+' : '') + a.bias + '</b><span>bias (min)</span></div><div><b>' + a.n + '</b><span>visits checked</span></div></section>' +
      '<a class="ask-cta lt-cta" href="#/load"><span class="spark">⚡</span><span><b>Live load test</b><small>Hammer the prediction engine with virtual users and watch p95 latency live</small></span><em>→</em></a>' +
      '<section class="detail-grid"><div class="panel wide"><h3>Predicted vs actual wait</h3><svg class="scatter" viewBox="0 0 340 340"><line x1="30" y1="310" x2="330" y2="30" class="diag"/><line x1="30" y1="310" x2="330" y2="310" class="axis"/><line x1="30" y1="310" x2="30" y2="20" class="axis"/>' + dots +
      '<text x="180" y="334" class="lbl">predicted (min)</text><text x="12" y="170" class="lbl" transform="rotate(-90 12 170)">actual (min)</text></svg>' +
      '<p class="muted small"><span class="dot simulated"></span> ' + sim + ' simulated backtest visits · <span class="dot token"></span> ' + real + ' completed tokens. Points on the diagonal are perfect predictions.</p></div>' +
      '<div class="panel"><h3>How the model works</h3><ol class="how"><li><b>Queue state:</b> people waiting, counters open and minutes per person (staff can update these).</li><li><b>Demand curve:</b> expected arrivals for each hour and weekday, so the app knows if the queue is building or easing.</li><li><b>Simulation:</b> 600 Monte Carlo runs of service times give a realistic range (P10–P90), not a single guess.</li><li><b>Forecast:</b> the queue is projected forward to when you will arrive and for every hour of the day.</li></ol>' +
      '<p class="muted small">A transparent statistical model, not a trained neural network. Demo data is simulated; with real check-in data the same pipeline would learn each place’s demand curve.</p></div></section>';
    return shell(h, 'insights');
  };

  V.staff = function () {
    var sel = loc(ui.staffLoc) || LOCS[0];
    var h = '<section class="hero small"><span class="badge">STAFF CONSOLE</span><h1>Update the <span>live queue</span></h1><p>Counter staff update the numbers in a few seconds. Predictions for everyone refresh instantly.</p></section>' +
      '<section class="panel form"><label>Place<select id="sLoc">' + LOCS.map(function (l) { return '<option value="' + l.id + '"' + (l.id === sel.id ? ' selected' : '') + '>' + esc(l.name + ' — ' + l.unit + ', ' + l.city) + '</option>'; }).join('') + '</select></label>' +
      '<div class="row3"><label>People waiting<input id="sQ" type="number" min="0" value="' + Math.round(queueOf(sel)) + '"></label><label>Counters open<input id="sC" type="number" min="1" value="' + sel.counters + '"></label><label>Minutes per person<input id="sM" type="number" min="1" step="0.5" value="' + sel.avgServiceMin + '"></label></div>' +
      '<button class="btn primary" data-act="staffSave">Push live update</button>' +
      '<hr><h3>Record a real visit</h3><p class="muted small">Add an observed wait to the accuracy report (like <code>ml-service/record_actual_wait.py</code>).</p>' +
      '<div class="row3"><label>Predicted (min)<input id="oP" type="number" min="0" value="' + predictFor(sel).waitP50 + '"></label><label>Actual (min)<input id="oA" type="number" min="0" placeholder="e.g. 32"></label><label>&nbsp;<button class="btn ghost" data-act="obsSave">Add observation</button></label></div>' +
      '<hr><button class="btn ghost" data-act="reset">Reset demo data</button></section>';
    return shell(h, 'staff');
  };

  /* ---------------- actions ---------------- */
  var A = {
    ltStart: function () { ltStart(); },
    ltStop: function () { ltStop(); },
    ltDl: function () { ltDownload(); },
    ltVU: function (el) { LT.maxVU = +el.getAttribute('data-v'); render(); },
    ltDur: function (el) { LT.dur = +el.getAttribute('data-v'); render(); },
    example: function (el) { askQuestion(el.getAttribute('data-v')); },
    mic: function () { toggleMic(); },
    askLang: function (el) { ui.askLang = el.getAttribute('data-v'); render(); },
    speak: function (el) { speak(+el.getAttribute('data-i')); },
    cat: function (el) { ui.cat = el.getAttribute('data-v'); render(); },
    sort: function () { ui.sort = ui.sort === 'wait' ? 'default' : 'wait'; render(); },
    travel: function (el) { ui.travel = +el.getAttribute('data-v'); render(); },
    join: function (el) {
      var l = loc(el.getAttribute('data-id')), p = predictFor(l, 0), q = Math.round(queueOf(l));
      S.token = { loc: l.id, number: 'W-' + (100 + Math.floor(rnd() * 800)), joinedAt: S.simNow, predicted: p.waitP50, startPos: Math.max(1, q), positionF: q, position: q, done: false };
      ui.notified = {}; save(); go('#/token');
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    },
    speed: function (el) { S.speed = +el.getAttribute('data-v'); save(); render(); toast('Demo speed ' + S.speed + '× — simulated time runs faster'); },
    notif: function () { Notification.requestPermission().then(function () { render(); }); },
    cancel: function () { S.token = null; save(); go('#/'); },
    staffSave: function () {
      var l = loc(document.getElementById('sLoc').value);
      S.queues[l.id] = Math.max(0, +document.getElementById('sQ').value || 0);
      l.counters = Math.max(1, +document.getElementById('sC').value || l.counters);
      l.avgServiceMin = Math.max(0.5, +document.getElementById('sM').value || l.avgServiceMin);
      S.staff[l.id] = S.simNow; save(); toast('Live update pushed for ' + l.name, 'ok');
    },
    obsSave: function () {
      var p = +document.getElementById('oP').value, a = document.getElementById('oA').value;
      if (a === '') { toast('Enter the actual wait', 'warn'); return; }
      S.obs.push({ loc: document.getElementById('sLoc').value, predicted: p, actual: +a, source: 'token' }); save(); toast('Observation added to the accuracy report', 'ok');
    },
    reset: function () { if (confirm('Reset all demo data?')) { localStorage.removeItem(KEY); location.hash = '#/'; location.reload(); } }
  };
  document.addEventListener('submit', function (e) {
    if (e.target.getAttribute('data-act') === 'askForm') { e.preventDefault(); var i = document.getElementById('askQ'); askQuestion(i && i.value); }
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var f = A[el.getAttribute('data-act')]; if (f) { e.preventDefault(); f(el); }
  });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'q') { ui.q = e.target.value; var g = document.getElementById('grid'); if (g) { var pos = e.target.selectionStart; render(); var q = document.getElementById('q'); q.focus(); q.setSelectionRange(pos, pos); } }
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'sLoc') { ui.staffLoc = e.target.value; render(); } });

  /* ---------------- live refresh without losing scroll/focus ---------------- */
  function liveRefresh() {
    var r = route(), clock = app.querySelector('.live');
    if (clock) clock.innerHTML = '<i></i>' + esc(clockLabel());
    var pill = app.querySelector('.token-pill'), t = S.token;
    if (pill && t) pill.innerHTML = '<b>Token ' + t.number + '</b> · ' + esc(loc(t.loc).name) + ' · ' + (t.done ? 'Your turn!' : t.position + ' ahead') + ' →';
    if (r.name === 'home' || r.name === '') {
      app.querySelectorAll('[data-live]').forEach(function (el) {
        var l = loc(el.getAttribute('data-live'));
        var tmp = document.createElement('div'); tmp.innerHTML = cardHtml({ l: l, p: predictFor(l) });
        el.innerHTML = tmp.firstChild.innerHTML;
      });
    } else if (r.name === 'place') {
      var l = loc(r.args[0]); if (!l) return;
      var wp = document.getElementById('waitPanel'); if (wp) wp.innerHTML = waitPanel(l, predictFor(l, ui.travel));
      var lq = document.getElementById('liveQ'); if (lq) lq.textContent = Math.round(queueOf(l));
    } else if (r.name === 'token') render();
  }

  /* ---------------- router ---------------- */
  function route() { var h = location.hash.replace(/^#\/?/, ''); var p = h.split('/'); return { name: p[0], args: p.slice(1) }; }
  function render() {
    var r = route(), v = V[r.name] || V.home;
    app.innerHTML = v(r.args);
    document.title = (r.name === 'place' && loc(r.args[0]) ? loc(r.args[0]).name + ' wait time · ' : '') + 'WAITLESS AI — Know the wait before you go';
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
  init(); render();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () { });
  window.WaitlessApp = { S: S, ui: ui }; // for tests
})();
