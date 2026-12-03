/*
 * WAITLESS AI — "Ask AI" assistant.
 *
 * Grounded answers: the app computes every number with the queue model (engine.js) and
 * sends that snapshot with the question. The AI (Gemini, through a server-side proxy that
 * keeps the key secret) only explains those numbers in the user's language. It never
 * invents a wait time. If the AI is unreachable, an offline rule-based answer is used,
 * so the assistant always works.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.WaitlessAssistant = factory(root.WaitlessEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAYS_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];

  /* Words people use for each place, in English, Hinglish and Hindi */
  var ALIASES = {
    'aiims-bhopal': ['aiims', 'ऐम्स', 'एम्स', 'एआईआईएमएस'],
    'hamidia-bhopal': ['hamidia', 'hamidiya', 'हमीदिया'],
    'my-indore': ['my hospital', 'm y hospital', 'm.y.', 'maharaja yeshwantrao', 'एमवाय', 'एम वाय', 'एमवाई'],
    'dh-rewa': ['district hospital', 'zila aspatal', 'jila aspatal', 'जिला अस्पताल', 'ज़िला अस्पताल'],
    'psk-bhopal': ['passport', 'psk', 'पासपोर्ट'],
    'rto-indore': ['rto', 'driving licence', 'driving license', 'licence', 'license', 'आरटीओ', 'लाइसेंस'],
    'aadhaar-indore': ['aadhaar', 'aadhar', 'adhar', 'आधार'],
    'bank-bhopal': ['bank', 'passbook', 'बैंक', 'पासबुक'],
    'lab-indore': ['lab', 'blood test', 'test', 'diagnostic', 'sample', 'लैब', 'जांच', 'जाँच', 'टेस्ट'],
    'rly-bhopal': ['railway', 'station', 'junction', 'train', 'ticket', 'reservation', 'रेलवे', 'स्टेशन', 'टिकट']
  };
  var CITY = { bhopal: ['bhopal', 'भोपाल'], indore: ['indore', 'इंदौर', 'इन्दौर'], rewa: ['rewa', 'रीवा'] };
  var CATEGORY = {
    hospital: ['hospital', 'aspatal', 'opd', 'doctor', 'अस्पताल', 'हॉस्पिटल', 'डॉक्टर', 'ओपीडी'],
    government: ['government', 'sarkari', 'office', 'दफ्तर', 'ऑफिस', 'सरकारी'],
    bank: ['bank', 'बैंक'], lab: ['lab', 'test', 'लैब', 'जांच'], transport: ['railway', 'station', 'train', 'स्टेशन', 'ट्रेन']
  };
  var HINGLISH = /\b(kitna|kitni|kab|hai|hain|mein|jaun|jaau|jau|jana|jaana|abhi|kal|aaj|sabse|kaha|kahan|kaun|kya|bheed|bhid|lagega|lagegi|kam|zyada|samay|waqt|subah|dopahar|shaam)\b/;

  function lang(text) {
    if (/[ऀ-ॿ]/.test(text)) return 'hi';
    return HINGLISH.test(text.toLowerCase()) ? 'hinglish' : 'en';
  }
  /* Latin words must match as whole words ("lab" must not match "available"); Hindi matches as a substring */
  function has(text, words) {
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (/^[\x00-\x7F]+$/.test(w)) {
        if (new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(text)) return true;
      } else if (text.indexOf(w) >= 0) return true;
    }
    return false;
  }

  /* What is the question about? */
  function parse(question, locs) {
    var t = ' ' + question.toLowerCase().replace(/[?.,!।]/g, ' ') + ' ';
    var places = locs.filter(function (l) { return has(t, ALIASES[l.id] || []); }).map(function (l) { return l.id; });
    var city = null; Object.keys(CITY).forEach(function (c) { if (has(t, CITY[c])) city = c; });
    var cat = null; Object.keys(CATEGORY).forEach(function (c) { if (!cat && has(t, CATEGORY[c])) cat = c; });
    var tomorrow = /\b(kal|tomorrow)\b/.test(t) || t.indexOf('कल') >= 0;
    var best = /\b(kab|when|best time|which time|what time|kis samay|kitne baje|time)\b/.test(t) || has(t, ['कब', 'किस समय', 'कितने बजे', 'सही समय', 'टाइम']);
    var shortest = /\b(sabse kam|least|shortest|lowest|fastest|kam wait|kam bheed|quickest)\b/.test(t) || has(t, ['सबसे कम', 'कम भीड़', 'कम समय']);
    // a city or category alone ("Indore hospital") means "compare these places"
    if (!places.length && (city || cat)) shortest = true;
    return { places: places, city: city, category: cat, tomorrow: tomorrow, best: best || tomorrow, shortest: shortest };
  }

  /* Best hour on a future day, from the typical demand curve */
  function bestOnDay(l, day) {
    var best = null;
    for (var h = l.open; h < l.close; h++) {
      var w = Math.round(E.typicalQueue(l, h, day) * l.avgServiceMin / l.counters);
      if (!best || w < best.wait) best = { hour: h, wait: w };
    }
    return best;
  }

  /* Snapshot of the model's numbers that the AI is allowed to use */
  function buildContext(rows, now) {
    var tomorrowDay = (now.day + 1) % 7;
    var lines = rows.map(function (r) {
      var l = r.l, p = r.p, bt = r.bt, bTom = bestOnDay(l, tomorrowDay);
      return [l.id, l.name + ' (' + l.unit + ')', l.city, l.category,
        'open ' + E.fmtHour(l.open) + '-' + E.fmtHour(l.close),
        p.open ? 'now: ' + p.waitP50 + ' min wait (likely ' + p.waitLow + '-' + p.waitHigh + '), ' + Math.round(r.q) + ' in queue, ' + p.trend.toLowerCase()
          : 'now: closed',
        bt.best ? 'best later today: ' + E.fmtHour(bt.best.hour) + ' (~' + bt.best.wait + ' min)' : 'best later today: none',
        bTom ? 'best tomorrow (' + DAYS[tomorrowDay] + '): ' + E.fmtHour(bTom.hour) + ' (~' + bTom.wait + ' min)' : ''
      ].join(' | ');
    });
    var hh = now.hour, mm = now.minute;
    return 'NOW: ' + DAYS[now.day] + ' ' + (hh % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + (hh < 12 ? ' AM' : ' PM') + ' IST' +
      '\nPLACES (id | name | city | category | hours | current estimate | best time):\n' + lines.join('\n');
  }

  /* ---------- offline answer (always available) ---------- */
  function fmtH(h, lg) {
    var s = E.fmtHour(h);
    if (lg !== 'hi') return s;
    var hr = h % 12 || 12;
    return (h < 12 ? 'सुबह ' : h < 16 ? 'दोपहर ' : 'शाम ') + hr + ' बजे';
  }
  var T = {
    en: {
      now: function (n, p, q) { return n + ': about ' + p.waitP50 + ' min wait right now (likely ' + p.waitLow + '–' + p.waitHigh + ' min), ' + q + ' people in the queue, ' + p.trend.toLowerCase() + '.'; },
      closed: function (n, o) { return n + ' is closed now. It opens at ' + o + '.'; },
      bestToday: function (h, w) { return ' Best time later today: ' + h + ' (~' + w + ' min).'; },
      bestTom: function (n, d, h, w) { return n + ' on ' + d + ': go around ' + h + ', expected wait about ' + w + ' min.'; },
      shortest: function (scope, list) { return 'Shortest waits' + scope + ' right now: ' + list + '.'; },
      none: 'No matching place is open right now.',
      help: 'I can tell you the wait at a place, the best time to go, or which place has the shortest wait. Try: "AIIMS mein abhi kitna wait hai?"'
    },
    hinglish: {
      now: function (n, p, q) { return n + ' mein abhi lagbhag ' + p.waitP50 + ' min ka wait hai (' + p.waitLow + '–' + p.waitHigh + ' min tak), line mein ' + q + ' log hain, aur queue ' + { Increasing: 'badh rahi hai', Decreasing: 'kam ho rahi hai', Stable: 'stable hai' }[p.trend] + '.'; },
      closed: function (n, o) { return n + ' abhi band hai. ' + o + ' khulega.'; },
      bestToday: function (h, w) { return ' Aaj sabse achha time: ' + h + ' (~' + w + ' min).'; },
      bestTom: function (n, d, h, w) { return n + ' ' + d + ' ko ' + h + ' ke aas-paas jaiye, wait lagbhag ' + w + ' min hoga.'; },
      shortest: function (scope, list) { return 'Abhi sabse kam wait' + scope + ': ' + list + '.'; },
      none: 'Abhi koi matching jagah khuli nahi hai.',
      help: 'Main bata sakta hoon kisi jagah par kitna wait hai, kab jaana best hai, ya kahan sabse kam wait hai. Poochiye: "AIIMS mein abhi kitna wait hai?"'
    },
    hi: {
      now: function (n, p, q) { return n + ' में अभी लगभग ' + p.waitP50 + ' मिनट का इंतज़ार है (' + p.waitLow + '–' + p.waitHigh + ' मिनट), लाइन में ' + q + ' लोग हैं, और भीड़ ' + { Increasing: 'बढ़ रही है', Decreasing: 'कम हो रही है', Stable: 'स्थिर है' }[p.trend] + '।'; },
      closed: function (n, o) { return n + ' अभी बंद है। ' + o + ' खुलेगा।'; },
      bestToday: function (h, w) { return ' आज जाने का सबसे अच्छा समय: ' + h + ' (~' + w + ' मिनट)।'; },
      bestTom: function (n, d, h, w) { return n + ' ' + d + ' को ' + h + ' के आसपास जाइए, इंतज़ार लगभग ' + w + ' मिनट होगा।'; },
      shortest: function (scope, list) { return 'अभी सबसे कम इंतज़ार' + scope + ': ' + list + '।'; },
      none: 'अभी कोई मिलती-जुलती जगह खुली नहीं है।',
      help: 'मैं बता सकता हूँ कि किसी जगह पर कितना इंतज़ार है, कब जाना अच्छा है, या कहाँ सबसे कम इंतज़ार है। पूछिए: "एम्स में अभी कितना इंतज़ार है?"'
    }
  };

  function localAnswer(question, rows, now) {
    var lg = lang(question), t = T[lg], intent = parse(question, rows.map(function (r) { return r.l; }));
    var byId = {}; rows.forEach(function (r) { byId[r.l.id] = r; });
    var tomDay = (now.day + 1) % 7, dayName = lg === 'hi' ? DAYS_HI[tomDay] : DAYS[tomDay];
    if (lg === 'hinglish') dayName = 'kal (' + DAYS[tomDay] + ')'; else if (lg === 'hi') dayName = 'कल (' + DAYS_HI[tomDay] + ')'; else dayName = 'tomorrow (' + DAYS[tomDay] + ')';

    var ethicsQuestion = /\b(ethics?|ethical|privacy|consent|bias|fairness|explainability|responsible ai|data safety|data safe|patient data|human oversight)\b/.test(question.toLowerCase()) ||
      has(question, ['नैतिकता', 'नैतिक', 'गोपनीयता', 'सहमति', 'पक्षपात', 'निष्पक्षता', 'जवाबदेही', 'डेटा सुरक्षा']);
    if (ethicsQuestion) {
      var ethicsAnswers = {
        en: 'Waitless AI is for operational queue planning, not diagnosis, treatment or clinical triage. Responsible use means collecting the minimum necessary data, clearly labelling simulated versus verified queue data, explaining uncertainty, testing prediction errors for unfair differences across locations and time windows, and keeping patient-impacting changes under authorized human control. The public demo uses simulated queues; browser-local staff updates are not a shared live clinic feed.',
        hinglish: 'Waitless AI sirf operational queue planning ke liye hai—diagnosis, treatment ya clinical triage ke liye nahi. Responsible use ka matlab hai minimum zaroori data lena, simulated aur verified queue data ko clearly label karna, prediction ki uncertainty batana, locations aur time slots ke across bias test karna, aur patient-impacting changes ke liye authorized staff ki approval rakhna. Public demo simulated queues use karta hai; browser-local staff updates shared live clinic feed nahi hain.',
        hi: 'Waitless AI केवल कतार प्रबंधन की योजना के लिए है—निदान, उपचार या क्लिनिकल ट्रायेज के लिए नहीं। जिम्मेदार उपयोग में मरीजों की गोपनीयता बचाने के लिए केवल जरूरी डेटा लेना, सिम्युलेटेड और सत्यापित कतार डेटा को स्पष्ट रूप से अलग दिखाना, अनुमान की अनिश्चितता बताना, अलग-अलग स्थानों और समय पर मॉडल की त्रुटियों में पक्षपात जांचना, और मरीजों को प्रभावित करने वाले बदलावों के लिए अधिकृत स्टाफ की मंजूरी रखना शामिल है। सार्वजनिक डेमो सिम्युलेटेड कतारों का उपयोग करता है; ब्राउज़र में किया गया स्टाफ अपडेट साझा लाइव क्लिनिक फीड नहीं है।'
      };
      return { answer: ethicsAnswers[lg], placeIds: [], lang: lg, topic: 'responsible-ai' };
    }

    if (intent.places.length) {
      var parts = intent.places.slice(0, 3).map(function (id) {
        var r = byId[id], n = r.l.name;
        if (intent.tomorrow) { var b = bestOnDay(r.l, tomDay); return t.bestTom(n, dayName, fmtH(b.hour, lg), b.wait); }
        var s = r.p.open ? t.now(n, r.p, Math.round(r.q)) : t.closed(n, fmtH(r.l.open, lg));
        if (r.bt.best && (intent.best || r.p.waitP50 > 20)) s += t.bestToday(fmtH(r.bt.best.hour, lg), r.bt.best.wait);
        return s;
      });
      return { answer: parts.join(' '), placeIds: intent.places.slice(0, 3), lang: lg };
    }
    if (intent.shortest) {
      var pool = rows.filter(function (r) { return r.p.open && (!intent.city || r.l.city.toLowerCase() === intent.city) && (!intent.category || r.l.category === intent.category); })
        .sort(function (a, b) { return a.p.waitP50 - b.p.waitP50; }).slice(0, 3);
      if (!pool.length) return { answer: t.none, placeIds: [], lang: lg };
      var scope = (intent.category ? ' (' + intent.category + ')' : '') + (intent.city ? ' · ' + intent.city.charAt(0).toUpperCase() + intent.city.slice(1) : '');
      var list = pool.map(function (r) { return r.l.name + ' ' + r.p.waitP50 + (lg === 'hi' ? ' मिनट' : ' min'); }).join(', ');
      return { answer: t.shortest(scope, list), placeIds: pool.map(function (r) { return r.l.id; }), lang: lg };
    }
    return { answer: t.help, placeIds: [], lang: lg };
  }

  /* ---------- AI answer through the proxy ---------- */
  function buildAgentPayload(question, rows, now) {
    var tomorrowDay = (now.day + 1) % 7;
    return {
      app: 'waitless',
      version: 2,
      question: question.slice(0, 300),
      text: buildContext(rows, now) + '\nQUESTION: ' + question.slice(0, 300),
      now: { day: DAYS[now.day], hour: now.hour, minute: now.minute, timezone: 'Asia/Kolkata' },
      places: rows.map(function (r) {
        var l = r.l, p = r.p, tomorrow = bestOnDay(l, tomorrowDay);
        return {
          id: l.id, name: l.name, city: l.city, category: l.category,
          isOpen: !!p.open, waitMinutes: p.waitP50, waitLow: p.waitLow, waitHigh: p.waitHigh,
          queuePeople: Math.round(r.q), trend: p.trend,
          bestToday: r.bt && r.bt.best ? { hour: r.bt.best.hour, waitMinutes: r.bt.best.wait } : null,
          bestTomorrow: tomorrow ? { hour: tomorrow.hour, waitMinutes: tomorrow.wait } : null,
          arrivalForecasts: [0, 15, 30, 60].map(function (minutes) {
            var forecast = E.predict(l, r.q, now, minutes);
            return { travelMinutes: minutes, waitMinutes: forecast.waitP50, isOpen: !!forecast.open };
          }),
          dataSource: r.source === 'staff' ? 'staff-updated' : 'simulated',
          updatedAt: r.updatedAt || null
        };
      })
    };
  }

  function askAI(question, rows, now, proxyUrl, timeoutMs) {
    if (!proxyUrl) return Promise.reject(new Error('no proxy'));
    var ids = rows.map(function (r) { return r.l.id; });
    var payload = buildAgentPayload(question, rows, now);
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs || 18000);
    return fetch(proxyUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('proxy ' + r.status);
      return r.json();
    }).then(function (j) {
      var raw = String(j.text || '').replace(/^\`\`\`(json)?|\`\`\`$/g, '').trim();
      var o = JSON.parse(raw);
      if (!o || typeof o.answer !== 'string' || !o.answer.trim()) throw new Error('empty answer');
      var placeIds = (Array.isArray(o.place_ids) ? o.place_ids : []).filter(function (id) { return ids.indexOf(id) >= 0; }).slice(0, 3);
      return {
        answer: o.answer.trim().slice(0, 700),
        placeIds: placeIds,
        lang: lang(question),
        ai: true,
        agentic: o.agentic === true,
        toolsUsed: Array.isArray(o.tools_used) ? o.tools_used.slice(0, 4) : []
      };
    }, function (e) { clearTimeout(timer); throw e; });
  }

  /* AI first, offline fallback; the result says which one answered */
  function ask(question, rows, now, proxyUrl) {
    return askAI(question, rows, now, proxyUrl).catch(function () {
      var r = localAnswer(question, rows, now); r.ai = false; return r;
    });
  }

  return { lang: lang, parse: parse, buildContext: buildContext, buildAgentPayload: buildAgentPayload, localAnswer: localAnswer, askAI: askAI, ask: ask, bestOnDay: bestOnDay };
});
