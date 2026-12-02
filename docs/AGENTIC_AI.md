# Waitless AI 2.0 — Generative + Agentic AI

## What changed

Waitless keeps its existing queue engine, token flow, staff console, React/Spring Boot/Python services, and Docker Compose setup. The existing browser Ask AI assistant sends a structured, minimal queue snapshot to the current Cloudflare Worker.

Gemini 3.8 Flash is the default generative model for the new Waitless agent (overridable with the existing MODEL Worker variable). Gemini provides the generative layer. The Worker provides the agent loop and four read-only tools:

1. `get_location_status(location_id)`
2. `compare_waits(city?, category?)`
3. `get_best_visit_time(location_id, day)`
4. `get_arrival_forecast(location_id, travel_minutes)`

Each tool reads only the snapshot created by the app. It cannot mutate queues or book/cancel appointments. Tool calls are validated against known location IDs and fixed forecast intervals. The Worker performs up to three tool rounds, then asks Gemini for a final JSON answer. If the Worker or Gemini is unavailable, the existing offline answer remains the fallback.

## Data flow

Question in Hindi / Hinglish / English
→ Existing Ask AI screen (docs/js/app.js)
→ Structured snapshot (docs/js/assistant.js): wait median and P10/P90 range, queue count, open state, trend, best time today/tomorrow, arrival forecasts, and data provenance
→ Cloudflare Worker (proxy/worker.js)
→ Gemini function-calling agent (up to 3 rounds)
→ Validated tool results returned to Gemini
→ Grounded final answer, existing mini-cards and speech output

## Why this design

- It uses the current Gemini key location; no API key is added to browser code or committed to Git.
- The agent does not invent queue numbers: tools return values already computed by the existing queue engine.
- The queue model remains the source of numerical estimates; an LLM does not replace the prediction model.
- No new container, database migration, or Docker Compose service is needed.
- The full-stack Kotlin/Spring Boot and FastAPI services remain unchanged in this increment.

## Data provenance

The static demo uses simulated queues by default. A queue update made through the existing browser Staff console is labelled `staff-updated` in that browser's snapshot. It is not a shared hospital live feed. A real deployment should move staff updates to authenticated server-side storage and attach server-generated timestamps.

## Deploy

1. Review and merge the `feature/agentic-ai-v2` branch.
2. In Cloudflare, update the existing Worker with `proxy/worker.js`. Keep the existing `GEMINI_API_KEY` secret and optional `MODEL` variable.
3. Confirm the Worker allows the production GitHub Pages origin. Never expose the key in `docs/js/config.js`.
4. Publish the updated GitHub Pages `docs/` site.
5. Run `node tests/engine.test.js` and `node tests/assistant.test.js`.

## Manual verification

- `AIIMS mein abhi kitna wait hai?` → expected tool: `get_location_status`.
- `Bhopal mein sabse kam wait kahan hai?` → expected tool: `compare_waits`.
- `Kal RTO kab jaun?` → expected tool: `get_best_visit_time` with tomorrow.
- `30 minute baad pahunchunga, kitna wait hoga?` → expected tool: `get_arrival_forecast`.
- With the Worker offline → existing offline answer is shown.
- With simulated data → the answer must not claim the queue is a live hospital feed.

## Next production increments (not included in this change)

- Move staff queue updates from browser localStorage to authenticated backend APIs with role-based access.
- Add appointment-slot integration only after a clinic supplies a supported API; require user confirmation before booking/cancellation.
- Add server-side tool traces, latency/error metrics and an automated agent evaluation set.
- Calibrate the waiting-time model only from consented, timestamped real queue observations; report MAE and prediction intervals by clinic.
- Avoid collecting health details for wait-time lookup.