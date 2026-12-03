# Waitless AI Digital Twin

## What it does

The Digital Twin is an interactive, deterministic what-if simulator for queue operations. It compares the current baseline with a proposed scenario using the same demand profile and starting queue.

The first increment supports:
- Location-level simulation across the locations already defined in docs/js/data.js.
- Demand multiplier (50%–180%).
- Additional staffed counters (0–5).
- Average service-time improvement (0%–35%).
- Forecast horizon (2–10 hours) at 15-minute resolution.
- Baseline vs scenario queue trajectory, peak wait, peak queue, modeled arrivals, modeled service completions and congestion duration.
- A transparent heuristic ranking of four experiment candidates: baseline, one extra counter, staggered arrivals and service-flow improvement.
- Browser-local save and JSON export.

## Model

At each 15-minute step:

arrivals = arrivalRate(location, hour, day) × stepMinutes × arrivalMultiplier

capacity = staffedCounters ÷ effectiveServiceMinutes × stepMinutes

served = min(queue + arrivals, capacity)

nextQueue = max(0, queue + arrivals − served)

The baseline uses the existing location profile and queue. The scenario applies the selected assumptions. The simulation uses the existing WaitlessEngine.arrivalRate and WaitlessEngine.isOpen functions, so it remains consistent with the demo demand profiles.

## What it does not do

- It does not change the actual queue, token state, staffing roster, appointment calendar or patient records.
- It does not claim that demo arrivals are live data.
- It does not automatically message patients or make staffing decisions.
- It does not make clinical recommendations.
- Its result is not a guarantee. The model is a planning aid, not a validated operational digital twin for a deployed clinic.

Staff updates currently live in the current browser's demo state. A production clinic deployment should move queue inputs to authenticated, shared server-side records, capture server timestamps and calibrate demand/service distributions with consented operational observations.

## Run locally

From the docs directory, run:

    python3 -m http.server 8080

Open http://localhost:8080/#/twin.

## Tests

Run:

    node tests/digital-twin.test.js
    node tests/engine.test.js
    node tests/assistant.test.js

## Next production increments

1. Persist staff-updated queue state in authenticated backend APIs with clinic/role boundaries.
2. Ingest verified arrival, service-start and service-complete timestamps.
3. Backtest the simulator and publish MAE, bias and interval coverage by location and time window.
4. Add scenario constraints such as staff availability, counter opening cost and maximum safe workload.
5. Expose a read-only scenario tool to the existing AI assistant so it can explain what-if results without being allowed to apply the plan.
6. Add audit-approved workflows for any future operational change; do not let an LLM directly change clinical priority or patient data.
