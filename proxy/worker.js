/*
 * AI proxy for BolRegister and WAITLESS AI (Cloudflare Worker, free tier).
 * Keeps the Gemini API key on the server as a secret (GEMINI_API_KEY), never in the app or the repo.
 * Two fixed jobs only:
 *   - default: extract BolRegister visit fields from a short, already-anonymised note (max 800 characters)
 *   - app: 'waitless': answer a queue question using ONLY the wait estimates the app sends (max 3500 characters)
 * Requests are accepted only from the project sites and are rate-limited.
 *
 * Deploy: Cloudflare dashboard -> Workers & Pages -> Create Worker -> paste this file -> Deploy.
 * Then Settings -> Variables and Secrets -> add Secret GEMINI_API_KEY. Optional plain variable MODEL.
 */
const ALLOWED_ORIGINS = ['https://2311srajan.github.io', 'http://localhost:8080', 'http://127.0.0.1:8080'];
const ACTIONS = ['ifa', 'calcium', 'td', 'vaccine', 'ors', 'referral', 'counselling', 'breastfeeding'];
const SYMPTOMS = ['bleeding', 'swelling', 'headache', 'blurred_vision', 'fever', 'convulsions', 'reduced_movement', 'breathless', 'vomiting', 'not_feeding', 'jaundice', 'cold_baby', 'abdominal_pain'];
const SYS = 'You extract structured data from an Indian ASHA health worker\'s spoken home-visit note. ' +
    'The note may be in Hindi (Devanagari), Hinglish (Roman Hindi) or English. ' +
    'Reply with ONLY one JSON object, no prose, with exactly these keys: ' +
    '"is_newborn" (boolean), "months_pregnant" (number or null), "bp_systolic" (number or null), "bp_diastolic" (number or null), ' +
    '"hb" (number or null, g/dL), "weight_kg" (number or null; convert grams to kg), "temperature_c" (number or null; convert Fahrenheit to Celsius), ' +
    '"baby_age_days" (number or null), "next_visit_in_days" (number or null; "two weeks" = 14, "next month" = 30, "kal" = 1), ' +
    '"actions" (array, only from: ' + ACTIONS.join(', ') + '; ifa = iron/folic acid tablets, td = TT/Td injection), ' +
    '"symptoms" (array, only from: ' + SYMPTOMS.join(', ') + '). ' +
    'Rules: use null when a value was not said; never guess; never diagnose; convert Hindi number words to digits ("सात" = 7, "do" = 2); ' +
    '"130 बटा 90" or "130 by 90" means BP 130/90; negated symptoms ("sujan nahi", "no bleeding") are NOT symptoms.';
const SYS_WAITLESS = 'You are the assistant inside WAITLESS AI, an app that estimates queue waiting times at hospitals, government offices, banks, labs and stations in Madhya Pradesh, India. ' +
    'You receive NOW (current day and time, IST), PLACES (one line per place with its id and the model\'s estimates) and a QUESTION. ' +
    'Answer ONLY from the numbers in PLACES. Never invent, round differently or change a number, and never guess a place that is not listed. ' +
    'If the question is not about waiting times or visiting these places, say briefly that you can only help with wait times for the listed places. ' +
    'Reply in the same language and script as the question: Hindi in Devanagari gets Hindi in Devanagari, Hinglish (Hindi in Roman letters) gets Hinglish, English gets English. ' +
    'Be short and practical: 1 to 3 sentences. When you give a current wait, include its likely range. Suggest the best time, or a listed alternative with a shorter wait, when it helps. ' +
    '"kal", "कल" or "tomorrow" means tomorrow: use the "best tomorrow" value. A closed place: say when it opens. ' +
    'Reply with ONLY one JSON object: {"answer": string, "place_ids": array of up to 3 ids from PLACES that the answer is about}.';
const hits = new Map(); // best-effort per-IP limit (per worker instance)

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (req.method === 'GET') return new Response('BolRegister + WAITLESS AI proxy is running. Key configured: ' + (env.GEMINI_API_KEY ? 'yes' : 'NO'), { headers: cors });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405, cors);
    if (!allowed) return json({ error: 'origin not allowed' }, 403, cors);
    if (!env.GEMINI_API_KEY) return json({ error: 'server key not configured' }, 500, cors);

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
    if (recent.length >= 20) return json({ error: 'rate limit, try again in a minute' }, 429, cors);
    recent.push(now); hits.set(ip, recent);

    let body;
    try { body = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400, cors); }
    const waitless = body && body.app === 'waitless';
    const text = String((body && body.text) || '').slice(0, waitless ? 3500 : 800);
    if (!text.trim()) return json({ error: 'empty text' }, 400, cors);

    const model = env.MODEL || 'gemini-2.5-flash';
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: waitless ? SYS_WAITLESS : SYS }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: { temperature: waitless ? 0.3 : 0, responseMimeType: 'application/json' }
      })
    });
    if (!r.ok) return json({ error: 'gemini error ' + r.status }, 502, cors);
    const j = await r.json();
    const cand = (j.candidates || [])[0] || {};
    const out = ((cand.content || {}).parts || []).map((p) => p.text || '').join('');
    return json({ text: out }, 200, cors);
  }
};
