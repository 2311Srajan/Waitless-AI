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
| ✦ Agentic AI assistant (voice) | Gemini generative answers plus read-only queue tools: look up a place, compare waits, find best visit times and forecast arrival. Hindi, Hinglish and English voice/text supported |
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

## Generative + Agentic AI: tool-using queue assistant

The Ask AI experience now uses a small agent loop in the existing Cloudflare Worker. Gemini handles natural-language understanding and response generation; it can choose from four **read-only tools** that execute against the structured queue snapshot computed by the app:

| Agent tool | What it does |
|---|---|
| `get_location_status` | Fetches a location's current wait range, queue size, trend and data provenance |
| `compare_waits` | Filters and ranks open places by city/category and estimated wait |
| `get_best_visit_time` | Retrieves the model's best visit time today or tomorrow |
| `get_arrival_forecast` | Retrieves the estimated wait for 0, 15, 30 or 60 minutes of travel |

**Agent loop:** user question → Gemini selects a tool → Worker validates and executes the tool against the supplied snapshot → tool result is returned to Gemini → Gemini writes a short answer in the user's language. The worker allows up to three tool rounds and returns only known location IDs.

**Grounding and safety:** tools are read-only; they cannot book/cancel appointments or alter clinic data. Queue numbers come from the existing prediction engine. The assistant labels staff-updated data separately from simulated demo data and must not describe simulated queues as live hospital feeds. No patient name, diagnosis, phone number or other personal health data is sent to the model.

The browser retains an offline Hindi/Hinglish/English rule-based fallback. To activate the upgraded agent on the hosted demo, deploy the updated `proxy/worker.js` to the existing Cloudflare Worker with the `GEMINI_API_KEY` secret configured. The source change alone does not deploy Cloudflare or GitHub Pages.

See [docs/AGENTIC_AI.md](docs/AGENTIC_AI.md) for architecture, tool contracts and a verification checklist.

## Responsible AI and healthcare ethics

The Ask AI assistant can explain Waitless AI's own responsible-AI safeguards in English, Hindi and Hinglish. It has a read-only `get_ai_ethics_policy` tool covering data minimization, consent and notice, provenance, fairness monitoring, explainability, human oversight and clinical boundaries. It can discuss these topics but must not diagnose, triage, recommend treatment or infer clinical urgency.

The offline assistant also has a multilingual ethics response, so basic privacy/fairness/limitations guidance remains available if the AI proxy is unavailable. See [docs/RESPONSIBLE_AI.md](docs/RESPONSIBLE_AI.md) for the product policy.

## Waitless AI 3.0: Digital Twin + Responsible AI

| Feature | What it does |
|---|---|
| Staff workload in every simulation | Longest stretch with every counter busy and no slack, plus staff-hours needed |
| Constrained planner | Tests 90 plans and keeps only those within real limits: staff available, achievable speed-up, whether visitors may be asked to come later, and a safe workload. Rejected plans list why |
| Backtest | 200 random runs of the same scenario: twin vs median gap, bias, and P10–P90 coverage on held-out runs. A self-consistency check, not real-world validation |
| Responsible AI checks | Scenario guardrails; an unsafe staff workload blocks the proposal |
| Human approval | Four-eyes rule: a supervisor or manager other than the proposer decides; warnings need a note; exportable audit trail. Nothing is changed automatically |
| Fairness audit | Error by type of place and city, flags cohorts told shorter waits than they face, ignores cohorts too small to judge, uses no demographic data |

Tests: `node tests/digital-twin.test.js` (12) and `node tests/responsible-ai.test.js` (8). See [docs/DIGITAL_TWIN.md](docs/DIGITAL_TWIN.md) and [docs/RESPONSIBLE_AI.md](docs/RESPONSIBLE_AI.md).

3.0 also fixes a bug that stopped the Digital Twin page from opening (a local variable hid `window.location`).

## Digital Twin operations lab

The new `#/twin` workspace simulates queue scenarios using the existing demand profiles. It compares a baseline with assumptions such as demand changes, additional staffed counters and improved service time, ranks experiment candidates and exports scenario results as JSON. The simulator is read-only: it does not change a real queue, appointment or staffing roster. See [docs/DIGITAL_TWIN.md](docs/DIGITAL_TWIN.md).

## Live load test
Open **⚡ Load test** (footer, or the Accuracy tab on mobile). Each virtual user is a Web Worker that sends full prediction requests back-to-back: the 400-run Monte Carlo wait range plus the arrival-time forecast. Users ramp 1 → half → max (hold) → half, like a k6 test. The page shows requests, req/s, p50/p95/p99, slowest request and errors live, checks **p95 < 45 ms**, and exports the results as JSON.

Sample run (4 virtual users, 10 s, 2-thread headless Chrome): **7,493 requests, ~750 req/s, p50 2.5 ms, p95 8.5 ms, p99 13 ms, 0 errors.**

The backend API also has a k6 test (`load-test.js`): 10 virtual users, 221 requests to `GET /api/v1/locations`, **0 failed, p50 4.09 ms, p95 8.58 ms, p99 19.59 ms** (raw k6 output in `load-test-raw.json`).

## UI tests
`ui-tests/` checks the web app in a real browser, and GitHub Actions runs both suites when the app or the tests change.

- **Selenium (Python, pytest, page objects), 19 tests:** search, category filter, sorting, arrival forecast, taking and leaving a token, staff updates and the accuracy report. A failed test saves a screenshot.
- **Cypress, 6 tests at phone size:** search with filters, focus while typing, script injection in the search box, a token followed until its turn comes, and the offline answer when the AI service returns 503.

```bash
cd ui-tests/selenium && pip install -r requirements.txt && pytest -v
cd ui-tests && npm ci && npm test
```

## Flutter app
`mobile/` is an Android client in Flutter: search and filter places, open one for its wait range, and refresh. It has separate loading, empty, error and retry states, and keeps the old list when a refresh fails. See [mobile/README.md](mobile/README.md) and the [demo video](mobile/demo/demo.mp4).

## Repository layout
```
mobile/       Flutter client (flutter_bloc, http) with tests
docs/         Static live demo (GitHub Pages): index.html, js/engine.js, js/app.js, js/data.js,
              js/assistant.js (Ask AI), js/loadworker.js (load test virtual user), js/config.js, sw.js
proxy/        Cloudflare Worker that keeps the Gemini key secret (shared with BolRegister)
ui-tests/     Selenium and Cypress browser tests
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
53 automated tests run in GitHub Actions on every push (Node 20 and Python 3.12). The Flutter app has 15 more, run when `mobile/` changes:
```bash
node tests/engine.test.js        # 7 tests: rates, open hours, forecast, wait range, best time, accuracy
node tests/assistant.test.js     # 9 tests: language detection, place matching, grounded answers, ranking, context size
node tests/digital-twin.test.js  # 12 tests: scenario simulation, staffing and demand changes, constrained planner, backtest, input validation
node tests/responsible-ai.test.js # 8 tests: scenario guardrails, proposals, four-eyes approval
node tests/agent.test.mjs        # 12 tests: Gemini tool-calling agent with a scripted model (no API key needed)
cd ml-service && python -m unittest test_synthetic   # 5 tests: prediction service
cd mobile && flutter test        # 15 tests: wait maths, API failures, every screen state, small phone with large text
k6 run load-test.js              # backend load test (needs the stack running)
```

### What the agent tests check
The agent in `proxy/worker.js` is tested end to end through the Worker's `fetch` handler, with Gemini replaced by a scripted model:
- tool results carry the real snapshot numbers, and an unknown location returns an error instead of invented data
- the tool loop stops after 3 rounds and forces a final JSON answer with tools switched off
- `place_ids` the model makes up are dropped, and the queue snapshot is sanitised (out-of-range numbers, fake "live" labels) before the model sees it
- the API key travels only in a request header and never appears in a response, even when Gemini fails
- other websites are refused and one IP is limited to 20 requests a minute

These tests prove the agent's guardrails and plumbing. They do not measure how well Gemini itself picks tools; that needs a run against the live model.

## Recent fixes
- `/api/v1/locations` now returns `currentPeople` and `avgServiceMinutes` (previously missing, so every prediction used 0 people ahead).
- The frontend API URL is configurable through `VITE_API_URL`.
- Build output (`backend/target`) and `.DS_Store` are no longer tracked.

## Roadmap
- QR check-in at the gate for real arrival counts
- Calibrate the model per place from finished tokens
- Integration with hospital OPD token systems (e.g. ORS / e-Hospital)

## My role
I used AI coding tools to build faster. I decided what to build and tested it.

- **Mine:** the idea of showing the wait before you travel, and the choice of features. The first version (October 2026) had a React dashboard, a Spring Boot API, a Python prediction service and a k6 load test.
- **Built with AI coding tools:** the live web demo, the voice assistant, the in-browser load test, the agent tests and the Flutter app in `mobile/`.

## Privacy
No login or patient identity is required for queue lookup. Demo queue/token state is stored in the browser's local storage. The AI assistant receives the question and a minimal location-level queue snapshot (estimates, forecast windows and data-source labels); it does not receive patient names, diagnoses or phone numbers.

## License
[MIT](LICENSE)
