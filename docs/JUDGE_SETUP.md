# Judge Setup and Testing Instructions

## Public demo

Public dashboard: `<YOUR_PUBLIC_DEMO_URL>`

No login should be required for the dashboard or read-only API endpoints. Replace the placeholder before Devpost submission and keep the deployment available through the end of the Judging Period.

## Fast local evaluation (no provider credentials required)

Requirements:

- Docker Desktop, or Node.js 20+ and MongoDB 7+.
- Internet access for live Yahoo Finance data when running market-data workflows.

```bash
npm ci
Copy-Item .env.example .env
docker compose up -d --build
```

Open `http://127.0.0.1:3000`.

The default checked-in configuration is safe and reproducible:

```dotenv
ZERO_COST_MODE=true
INFERENCE_MODE=local
JURY_MODE=false
```

It runs the complete product workflow with deterministic local inference. The dashboard and persisted records label this as local inference. It should be used to evaluate installation, risk controls, persistence, auditing, and interface behavior — not to verify a remote multi-model claim.

Stop local services with:

```bash
docker compose down
```

## Automated checks

```bash
npm run test:free
npm run test:local-smoke
```

`test:free` validates source conventions, unit behavior, MongoDB persistence, startup, HTTP routes, security headers, and dashboard assets. The test databases are isolated from the operational database.

## Live remote-provenance verification

This step is only for an operator with their own remote-provider credentials. Do not ask judges to provide API keys.

```dotenv
ZERO_COST_MODE=false
INFERENCE_MODE=auto
JURY_MODE=true
```

Add the five corresponding provider credentials to `.env`, then run:

```bash
npm run verify:jury
```

The command makes one minimal request per configured provider and fails if a request resolves to local inference. After a pass, a fresh War Room transcript and `/api/status` provide visible provenance evidence.

## Useful read-only endpoints

- `/health`
- `/ready`
- `/api/status`
- `/api/leaderboard`
- `/api/analytics/overview`
- `/api/models/fingerprints`
- `/api/analytics/decision-integrity`
- `/api/audit/receipts`

Administrative endpoints are intentionally protected and are not necessary for judging. Never publish `ADMIN_API_KEY`.
