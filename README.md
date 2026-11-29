# WAITLESS AI 🚦
### Know the wait. Before you go.

**Live demo:** https://2311srajan.github.io/Waitless-AI/ (works on a phone and can be installed as an app; no server or login needed)

People in India lose hours in queues at hospitals, passport and RTO offices, Aadhaar centres, banks and labs, often because they don't know when to go. WAITLESS AI estimates the current wait as an honest **range**, shows the **best time to visit today**, and gives you a **virtual token** so you can wait somewhere else.

> **Demo mode:** the live demo runs entirely in the browser with **simulated queues** for 10 Madhya Pradesh locations, built from typical demand patterns. It is not a live feed from these places. Staff can push real numbers from the Staff tab.

## What it does
| Feature | Detail |
|---|---|
| Wait range, not a single guess | Monte Carlo simulation of the queue gives P10–P90 and a median wait |
| "When will you reach?" | Forecasts the queue at your arrival time (now, +15, +30, +60 min travel) |
| Best time today | Hour-by-hour forecast from that place's demand profile and counters |
| Virtual token | Progress ring, an alert when 3 people are left, demo speed 1× / 10× / 60× |
| Smarter alternatives | Similar places nearby (same city first) with a shorter wait |
| Accuracy dashboard | Predicted vs actual for every finished token: MAE, % within ±10 min, bias |
| Staff console | Update queue length, open counters and service time in seconds |
| Share | Send the wait estimate on WhatsApp |
| ✦ Ask AI (voice) | Ask in Hindi, Hinglish or English, by voice or text: "AIIMS mein abhi kitna wait hai?", "पासपोर्ट ऑफिस कब जाऊं?". Answers can be read aloud |
| ⚡ Live load test | Run a real load test in the browser: virtual users on separate threads, k6-style ramp, live req/s and p50/p95/p99, pass/fail on p95 < 45 ms, JSON export |
| PWA | Offline shell, installable, works on low-end Android Chrome |

## How the prediction works (honest version)
It is a queueing model, not a black box:
1. **Arrivals:** each place has a peak arrivals/hour, scaled by an hour-of-day profile for its category (hospital, government, bank, lab, transport) and a day-of-week factor.
2. **Service:** open counters ÷ average service time.
3. **Forecast:** a step-by-step fluid forecast of the queue gives the "at arrival" estimate and the best hour.
4. **Uncertainty:** service times are simulated (gamma-distributed) 400 times to get the wait range.
5. **Learning loop:** every completed token is stored as an observation and scored on the Accuracy tab, which is where a trained model (the `ml-service`) would replace or calibrate these defaults.

The backtest points on the Accuracy tab are marked as **simulated** until real tokens finish.

## Ask AI: grounded, never made-up numbers
1. The app computes every number with the queue model: current wait and range, queue size, trend, best time today and tomorrow for each place.
2. That snapshot (about 2.3 KB, no personal data) and the question go to a **Cloudflare Worker** (`proxy/worker.js`). The worker holds the Gemini API key as a server-side secret, so **no key is in this repo or in the app**.
3. Gemini is told to answer only from those numbers, in the user's language and script, and to return the ids of the places it talks about. The app shows those places as tappable cards and drops any id it doesn't know.
4. If the AI is unreachable, an **offline rule-based answer** (Hindi, Hinglish, English) uses the same numbers, so the assistant always works. Each answer is labelled with which one produced it.

## Live load test
Open **⚡ Load test** (footer, or the Accuracy tab on mobile). Each virtual user is a Web Worker that sends full prediction requests back-to-back: the 400-run Monte Carlo wait range plus the arrival-time forecast. Users ramp 1 → half → max (hold) → half, like a k6 test. The page shows requests, req/s, p50/p95/p99, slowest request and errors live, checks **p95 < 45 ms**, and exports the results as JSON.

Sample run (4 virtual users, 10 s, 2-thread headless Chrome): **7,493 requests, ~750 req/s, p50 2.5 ms, p95 8.5 ms, p99 13 ms, 0 errors.**

The backend API also has a k6 test (`load-test.js`): 10 virtual users, 221 requests to `GET /api/v1/locations`, **0 failed, p50 4.09 ms, p95 8.58 ms, p99 19.59 ms** (raw k6 output in `load-test-raw.json`).

## Repository layout
```
docs/         Static live demo (GitHub Pages): index.html, js/engine.js, js/app.js, js/data.js,
              js/assistant.js (Ask AI), js/loadworker.js (load test virtual user), js/config.js, sw.js
proxy/        Cloudflare Worker that keeps the Gemini key secret (shared with BolRegister)
tests/        Engine unit tests (node tests/engine.test.js)
frontend/     React + Vite dashboard for the full stack
backend/      Java 21 + Spring Boot REST + WebSocket API
ml-service/   Python FastAPI prediction service
```

## Run the live demo locally
```bash
cd docs && python3 -m http.server 8080
# open http://localhost:8080
```

## Run the full stack
```bash
docker compose up --build
```
- Frontend: http://localhost:5173 (set `VITE_API_URL` to point at another backend)
- Backend: http://localhost:8080/api/v1/locations
- AI service: http://localhost:8000/docs

```bash
curl -X POST http://localhost:8080/api/v1/predict \
  -H 'Content-Type: application/json' \
  -d '{"locationId":"aiims-bhopal","peopleAhead":47,"serviceRatePerHour":38,"minutesOpen":210,"dayOfWeek":2,"hour":14,"appointments":65}'
```

## Tests
```bash
node tests/engine.test.js      # 7 tests: rates, open hours, forecast, wait range, best time, accuracy
node tests/assistant.test.js   # 7 tests: language detection, place matching, grounded answers, ranking, context size
k6 run load-test.js            # backend load test (needs the stack running)
```

## Recent fixes
- `/api/v1/locations` now returns `currentPeople` and `avgServiceMinutes` (previously missing, so every prediction used 0 people ahead).
- The frontend API URL is configurable through `VITE_API_URL`.
- Build output (`backend/target`) and `.DS_Store` are no longer tracked.

## Roadmap
- QR check-in at the gate for real arrival counts
- Calibrate the model per place from finished tokens
- Integration with hospital OPD token systems (e.g. ORS / e-Hospital)

## Privacy
No login and no personal data. The demo keeps everything in the browser's local storage. The AI assistant only receives the question and the model's wait estimates.
