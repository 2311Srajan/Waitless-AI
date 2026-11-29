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
| PWA | Offline shell, installable, works on low-end Android Chrome |

## How the prediction works (honest version)
It is a queueing model, not a black box:
1. **Arrivals:** each place has a peak arrivals/hour, scaled by an hour-of-day profile for its category (hospital, government, bank, lab, transport) and a day-of-week factor.
2. **Service:** open counters ÷ average service time.
3. **Forecast:** a step-by-step fluid forecast of the queue gives the "at arrival" estimate and the best hour.
4. **Uncertainty:** service times are simulated (gamma-distributed) 400 times to get the wait range.
5. **Learning loop:** every completed token is stored as an observation and scored on the Accuracy tab, which is where a trained model (the `ml-service`) would replace or calibrate these defaults.

The backtest points on the Accuracy tab are marked as **simulated** until real tokens finish.

## Repository layout
```
docs/         Static live demo (GitHub Pages): index.html, js/engine.js, js/app.js, js/data.js, sw.js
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
node tests/engine.test.js   # 7 tests: rates, open hours, forecast, wait range, best time, accuracy
```

## Recent fixes
- `/api/v1/locations` now returns `currentPeople` and `avgServiceMinutes` (previously missing, so every prediction used 0 people ahead).
- The frontend API URL is configurable through `VITE_API_URL`.
- Build output (`backend/target`) and `.DS_Store` are no longer tracked.

## Roadmap
- QR check-in at the gate for real arrival counts
- Calibrate the model per place from finished tokens
- Hindi interface and voice ("AIIMS mein kitna wait hai?")
- Integration with hospital OPD token systems (e.g. ORS / e-Hospital)

## Privacy
No login and no personal data. The demo keeps everything in the browser's local storage.
