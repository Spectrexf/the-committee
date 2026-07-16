# The Committee

**A transparent, multi-agent paper-trading research lab for personal financial learning.**

The Committee turns real market data into a documented investment debate. Specialist agents review the same market snapshot in two rounds, a risk manager can veto a trade, and a chairman records the final simulated decision. Every outcome is paper-traded, auditable, and used to recalibrate agent influence over time.

> This is an educational paper-trading application. It does not execute orders, hold customer funds, or provide financial advice.

## Hackathon category

**Primary category: Apps for Your Life.** The product helps an individual understand how a disciplined investment decision is formed: technical evidence, risk constraints, dissent, uncertainty, and later outcome review are visible instead of hidden behind a single recommendation.

The prepared Devpost copy, three-minute demo script, judge setup, and evidence checklist are in [`docs/`](docs/).

## The problem

Consumer investing tools often show a price chart or a confident signal without explaining who disagreed, how risk changed the decision, or whether the signal improved over time. That encourages overconfidence.

The Committee makes uncertainty visible. It is deliberately designed to explain **why no trade is often the right result**.

## What the product does

- Retrieves real market data from Yahoo Finance.
- Calculates RSI, ATR, ADX, price momentum, and volume change.
- Runs a two-round debate between Quant, Risk, Macro, Sentiment, and Contrarian agents.
- Uses a Chairman to synthesize the second round.
- Applies hard portfolio controls before any simulated position opens.
- Runs three independent desks: Crypto, Commodities, and Macro.
- Creates paper trades with entry price, notional, fees, stop-loss, take-profit, and close reason.
- Re-evaluates closed trades and adjusts each agent's weight between `0.20` and `2.00`.
- Publishes a leaderboard, a transcript-style War Room, model fingerprints, decision-integrity tests, and cryptographic evidence receipts.

## Product experience

The responsive dashboard is available in Spanish, English, and Portuguese. It includes:

- A capital and exposure overview.
- A multi-desk performance leaderboard with capital-history charts.
- Portfolio intelligence and agent accuracy metrics.
- A **War Room** showing both debate rounds and the Chairman's pinned verdict.
- A **Model Fingerprint** radar and table based on observed provider/model provenance.
- A **Decision Integrity Lab** that removes each vote counterfactually to test whether a decision was fragile.
- A **Proof Ledger** that exposes a SHA-256 receipt and optional HMAC signature for every recorded debate.

The visual design uses a high-contrast editorial interface with an original subtle damask pattern. It does not depend on third-party logos or image assets.

## Architecture

```text
Yahoo Finance market data
          |
          v
Five specialist agents -> weighted two-round debate -> Chairman
          |                         |                   |
          |                         v                   v
          |                  risk + exposure gates   DebateLog receipt
          v
Paper Trade -> outcome evaluation -> adaptive AgentWeight -> Leaderboard
```

### Desks

| Desk | Watchlist | Schedule |
| --- | --- | --- |
| Crypto Desk | `BTC-USD`, `ETH-USD` | Hourly |
| Commodities Desk | `GC=F`, `CL=F` | Every 4 hours |
| Macro Desk | `^GSPC`, `DX-Y.NYB` | Every 6 hours |

The deliberately low schedules prevent needless API traffic. A desk processes its watchlist sequentially.

### Safety gates

A new position requires all of the following:

1. A weighted `buy` consensus.
2. A `buy` verdict from the Chairman.
3. A valid Risk Manager assessment with no high-confidence veto.
4. Portfolio capacity and desk-exposure limits.

The default simulation opens no more than two positions per desk, six globally, and limits each desk's exposure to 30% of its initial capital.

## Inference provenance: development versus verified demo

The repository intentionally supports three honest operating modes. The checked-in `.env.example` uses the first mode so the application can always be evaluated without paid inference.

| Mode | Purpose | Remote model calls | Local fallback |
| --- | --- | --- | --- |
| `ZERO_COST_MODE=true`, `INFERENCE_MODE=local` | Reproducible development and judge setup | No | The deterministic local engine is used and recorded as `local-deterministic-v1` |
| `ZERO_COST_MODE=false`, `INFERENCE_MODE=auto` | Resilient normal operation | Each agent tries its configured provider | Yes, with explicit provenance |
| `JURY_MODE=true` | Recorded live demo / judge verification | Required for every configured provider | **Never** |

`JURY_MODE` is a strict integrity gate. It requires `ZERO_COST_MODE=false`, `INFERENCE_MODE=auto`, and credentials for every configured provider. If any remote provider is unavailable, the debate fails instead of silently producing local output. The persisted debate records the requested provider, effective provider, and effective model for every response.

The dashboard and API only claim cross-provider evidence when more than one effective remote provider participated. Local development records are explicitly labelled and must not be presented as multi-model evidence.

## Quick start: reproducible local evaluation

Requirements: Node.js 20+ and MongoDB 7+ (or Docker Desktop).

```bash
npm ci
Copy-Item .env.example .env
docker compose up -d
```

Open `http://127.0.0.1:3000`.

This default configuration is intentionally zero-cost and uses the deterministic local engine. It validates the end-to-end product mechanics, data persistence, risk gates, scheduler, dashboard, and audit trail without representing itself as remote AI inference.

## Verified remote jury/demo mode

Create real provider credentials in your own provider accounts. Never place them in a repository, screenshot, video, or Devpost form.

```dotenv
ZERO_COST_MODE=false
INFERENCE_MODE=auto
JURY_MODE=true
DEMO_SAFE_MODE=true

GROQ_API_KEY=...
MISTRAL_API_KEY=...
GEMINI_API_KEY=...
CEREBRAS_API_KEY=...
GITHUB_MODELS_TOKEN=...
```

Then run the live provenance check before recording a demo:

```bash
npm run verify:jury
```

It sends one minimal JSON request to each configured provider and exits non-zero if a provider is missing, fails, returns invalid JSON, or resolves to local inference. It intentionally consumes the relevant provider quota. Only after all five checks pass should a live multi-provider War Room be shown in a submission video.

`DEMO_SAFE_MODE=true` masks provider and model trademarks in the dashboard as neutral remote routes while preserving the actual provenance in persisted records. Use it for a recording unless you have permission to show the relevant third-party marks.

Start the app after a successful verification:

```bash
npm start
```

`GET /api/status` exposes configuration readiness without exposing credentials. It is a configuration signal, not a substitute for the live verification command or the persisted effective-provider evidence.

## Test commands

```bash
# Free: style, unit, database, and HTTP checks.
npm run test:free

# End-to-end workflow with Yahoo Finance and local deterministic inference.
npm run test:local-smoke

# Live, strict verification of all configured remote providers.
npm run verify:jury
```

The automated test scripts use isolated MongoDB database names and do not clean the operational database.

## Main API endpoints

- `GET /health` and `GET /ready`
- `GET /api/status`
- `GET /api/leaderboard`
- `GET /api/analytics/overview`
- `GET /api/analytics/desks/:deskName`
- `GET /api/analytics/decision-integrity`
- `GET /api/models/fingerprints`
- `GET /api/audit/receipts` and `GET /api/audit/receipts/:sessionId`
- `GET /api/debate/latest`, `GET /api/debate/history`, and `GET /api/debate/transcript/:sessionId`
- `GET /api/agents/weights`
- `POST /api/debate/run` and `POST /api/debate/self-correct` (protected by `ADMIN_API_KEY`)

## Deployment

The repository contains a non-root Node 20 Alpine Dockerfile, a MongoDB 7 Docker Compose configuration with health checks and persistent storage, and a PM2 ecosystem file.

For any public demo, set a long random `ADMIN_API_KEY`, an `AUDIT_SIGNING_SECRET` of at least 32 random bytes, and a production MongoDB URI. Do not expose the admin key in a public Devpost testing instruction. The public dashboard and read-only endpoints need no login.

## Third-party services and data

- **Yahoo Finance / `yahoo-finance2`** provides market data. Use is subject to the applicable Yahoo terms.
- Remote inference providers are optional and are used only when the project owner configures credentials and accepts their terms.
- Chart.js is bundled as a dependency and served locally as a CDN fallback.

No third-party provider logo, copyrighted music, or third-party image asset is required for the product or the suggested demo video.

## How Codex and GPT-5.6 were used

The project was built and meaningfully extended through Codex with GPT-5.6 during Build Week. Codex accelerated the implementation of the CommonJS class architecture, Mongoose models, two-round orchestration, tests, multi-desk scheduler, accessibility work, deployment files, and the complete dashboard.

Human product decisions remained explicit: paper trading rather than execution, a Risk Manager veto, strict provenance, conservative portfolio limits, and the rule that a local fallback must never be represented as a remote multi-model debate.

Before submitting, complete [`docs/HACKATHON_EVIDENCE.md`](docs/HACKATHON_EVIDENCE.md) with the actual `/feedback` Codex Session ID, the final commit SHA, repository URL, and evidence created during the Submission Period. Do not invent or reuse an unrelated Session ID.

## Devpost submission kit

- [`docs/DEVPOST_SUBMISSION.md`](docs/DEVPOST_SUBMISSION.md): English copy for the Devpost fields.
- [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md): a sub-three-minute recording plan.
- [`docs/JUDGE_SETUP.md`](docs/JUDGE_SETUP.md): reproducible judge instructions.
- [`docs/HACKATHON_EVIDENCE.md`](docs/HACKATHON_EVIDENCE.md): eligibility and provenance record.
- [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md): final manual checklist.

## License

Released under the [MIT License](LICENSE).
