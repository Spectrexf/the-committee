# Devpost Submission Copy

Replace every value in angle brackets before publishing. Keep the final submission in English.

## Category

**Apps for Your Life**

## Project name

**The Committee — Explainable AI Paper-Trading Lab**

## Tagline

See how an investment decision is debated, risk-checked, and audited before a simulated trade is allowed.

## Short description

The Committee is a transparent personal-finance learning app that turns real market data into an auditable AI investment debate. Five specialist agents review the same market snapshot in two rounds, a Risk Manager can veto a trade, and a Chairman records the final paper-trading decision. Every decision includes provenance, risk controls, outcome tracking, and a public evidence receipt.

## Inspiration

Most investing interfaces show a chart and a confident action. They rarely show uncertainty, dissent, risk constraints, or whether a recommendation improved over time. That makes it easy to confuse a signal with understanding.

I wanted to build an experience where a user can inspect a decision before trusting it. A good outcome is not always a trade; sometimes the most useful decision is a documented `hold`.

## What it does

The Committee retrieves current market data, calculates technical indicators, and sends one shared market snapshot to specialist agents: Quant, Risk, Macro, Sentiment, and Contrarian. They debate in two rounds, then the Chairman synthesizes their final positions.

The system opens a paper position only after weighted agreement, a positive Chairman verdict, a valid Risk Manager assessment without veto, and portfolio-capacity checks. Positions have simulated fees, stop-loss, take-profit, and outcome evaluation. Closed trades recalibrate agent weights so past performance changes future influence.

The dashboard makes the mechanism inspectable through:

- Three desks: Crypto, Commodities, and Macro.
- A public capital leaderboard and capital-history chart.
- A transcript-style War Room for both debate rounds.
- Model Fingerprints based on effective provider/model provenance.
- A counterfactual Decision Integrity Lab that removes one vote at a time.
- Cryptographic decision receipts in the Proof Ledger.

This is educational paper trading only. It never sends an order to a broker and is not financial advice.

## How it was built

The application is a Node.js and Express service with MongoDB/Mongoose persistence, Yahoo Finance market data, a vanilla JavaScript dashboard, Chart.js visualizations, and Docker/PM2 deployment support.

I built and extended the project with Codex and GPT-5.6. Codex accelerated the class-based architecture, agent orchestration, test suite, dashboard, multilingual accessibility work, deployment configuration, and evidence system. I made the product decisions around the paper-trading scope, hard risk veto, strict provenance, and conservative portfolio constraints.

The inference layer is intentionally provider-agnostic. During development it can use a deterministic local engine without cost. For the recorded live demo, `JURY_MODE=true` disables local fallback entirely: every displayed response must come from a configured remote provider or the debate fails. The app records the effective provider and model for every response, so it never presents local fallback output as a multi-model debate.

## Challenges I ran into

The hardest problem was not producing a vote; it was making the vote credible. A fallback that keeps an app running can become misleading if it is visually indistinguishable from a real model response. I solved that by persisting actual provenance, making cross-provider claims conditional on effective providers, and adding a strict jury mode that refuses fallback entirely.

I also had to avoid building a pseudo-broker. The app has no trading integration, enforces explicit risk gates, models fees, and keeps its purpose educational.

## Accomplishments that I am proud of

- A complete runnable product rather than a static mockup.
- A paper-trading decision cannot bypass risk, exposure, and Chairman controls.
- Every debate becomes a verifiable evidence record.
- The interface communicates uncertainty and dissent instead of only displaying a recommendation.
- The same project is reproducible in zero-cost local mode and can be verified in strict remote mode for a live demo.

## What I learned

Explainability needs product constraints, not just a polished chart. Provenance, failure handling, and reproducibility must be designed into the workflow before the UI is built. I also learned that a `hold` result can be a first-class, useful outcome when the system makes uncertainty visible.

## What's next

- Add user-defined financial learning goals and watchlists.
- Add historical scenario replay with explicit data-source timestamps.
- Add a read-only share link for one fully auditable debate.
- Evaluate calibration over longer paper-trading windows before considering any broader research use.

## Built with

- Codex and GPT-5.6
- Node.js, Express, MongoDB, Mongoose
- Yahoo Finance / `yahoo-finance2`
- OpenAI-compatible inference clients
- Chart.js
- Docker Compose and PM2

## Links to complete before submission

- Public demo: `<YOUR_PUBLIC_DEMO_URL>`
- YouTube demo video: `https://youtu.be/DPfv5QaqeKM`
- Repository: `<YOUR_REPOSITORY_URL>`
- Codex `/feedback` Session ID: `<YOUR_CODEX_SESSION_ID>`

Only publish a multi-provider claim after `npm run verify:jury` passes and a fresh recorded debate shows non-local effective providers.
