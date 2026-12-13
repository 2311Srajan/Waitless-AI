# Waitless AI — Responsible AI and Ethics

Waitless AI is an operational queue-planning product. It is not a clinical decision-support system.

## Product boundaries

- Queue estimates must never be used as a proxy for medical urgency.
- The product must not diagnose, triage, recommend treatment or change clinical priority.
- Qualified clinical staff retain authority over clinical triage and priority.
- AI-generated recommendations are suggestions for authorized staff to review, not instructions to execute automatically.

## Core principles

### 1. Privacy and data minimization

Queue lookup should work without a patient name, phone number, diagnosis or medical record. Collect the least data needed for the specific workflow. Do not send patient-identifiable or clinical data to a language model for a queue estimate.

For a real clinic deployment, define a clear purpose, notice, lawful basis/consent flow where applicable, retention schedule, deletion process and access controls before collecting operational data.

### 2. Consent and transparency

Explain what data is collected, why it is used, who can access it and how long it is retained. Do not imply that a user has consented merely because they used a public demo.

### 3. Data provenance

Every queue display and AI answer should distinguish:
- **Simulated demo data** — generated from typical demand profiles, not a live feed.
- **Staff-entered data** — manually updated by a staff member; the current public demo stores this in the browser and does not share it between users.
- **Verified integration data** — data received from an authenticated clinic/system integration, with a trustworthy source timestamp.

Never describe simulated or browser-local data as a live hospital feed.

### 4. Fairness and monitoring

Prediction error can vary by location, time of day, service type, patient flow or data quality. Before deployment, evaluate error and interval coverage across relevant clinic/service cohorts. Investigate systematic overestimation and underestimation, missing data and operational differences. Do not use demographic attributes to allocate queue priority.

### 5. Explainability and uncertainty

Show that estimates are model outputs, not guarantees. Explain the input signals at an appropriate level and report uncertainty ranges. Track MAE, bias and interval coverage using timestamped real observations before making performance claims.

### 6. Human oversight

Require authenticated, role-based human approval for patient-impacting actions, staffing changes, bookings, cancellations or queue policy changes. Keep an audit trail of the recommendation, approver, action and timestamp. The AI must not directly change clinical priority.

### 7. Security and accountability

A production release needs encryption in transit and at rest, secret management, role-based access, tenant isolation, audit logs, rate limits, retention controls, incident response and a process for users/staff to report errors.

## How 3.0 puts these principles into the product

These run in the Digital Twin page (`#/twin`) and are implemented in `docs/js/responsible-ai.js`, with tests in `tests/responsible-ai.test.js`.

### Scenario guardrails
Before a scenario can be proposed, it is checked:
| Check | Result |
|---|---|
| Clinical boundary | Always shown: the twin cannot change triage, priority or records |
| Staff workload | **Blocks** the proposal if staff would work longer than the limit at full load with no slack; warns near the limit |
| Arrival shifting | Warns. At hospitals: only for non-urgent visits, never defer urgent symptoms, nobody is messaged automatically |
| Extra counters | Warns: confirm trained staff are available without overloading another shift |
| Faster service | Warns: an assumption; faster must not mean rushed |
| Data provenance | Warns when inputs are simulated rather than staff-entered |

### Human approval with a four-eyes rule
A proposal needs a name, a role and a reason. Only a supervisor or manager can decide, never the person who proposed it. Approving a scenario that has warnings requires a note on how they will be handled. Every step is written to an audit trail that can be exported as JSON. Approval records a decision only: nothing in the queue, roster or patient records changes. In the demo the log lives in one browser; a real deployment needs authenticated users and a server-side, tamper-evident log.

### Fairness audit
Prediction error from the Accuracy report is split by type of place and by city: MAE, bias and share within ±10 minutes. Cohorts are flagged when their error is more than 5 minutes above average, or when they are systematically told a shorter wait than they face (the more harmful error, because people plan around it). Cohorts with fewer than 20 visits are marked as too small to judge instead of being called unfair. No demographic data is collected or used. While most observations are simulated, the page says so and the audit is a demonstration of the method.

## What the AI assistant may discuss

The assistant may explain:
- queue estimates, model uncertainty and data provenance;
- how the product limits data collection;
- consent, privacy, fairness, transparency and human oversight principles;
- product limitations and safe operational use.

The assistant must not:
- request unnecessary patient or health information;
- diagnose, triage, recommend treatment or infer urgency from symptoms;
- override a clinician's priority decision;
- claim legal compliance, regulatory approval or certification without evidence;
- claim that a task was completed unless a verified tool did it.

## Current demo limitations

The public GitHub Pages demo uses simulated queues. Staff updates are browser-local and are not a shared clinic feed. Its wait estimates and digital-twin scenarios are demonstrations of the model, not validated live operational forecasts.

Before a clinic pilot, replace browser-local demo state with authenticated shared APIs, record trustworthy event timestamps, obtain appropriate approvals, conduct privacy/security review and validate predictions using representative real observations.

This document is product guidance, not legal advice or a claim of regulatory certification.
