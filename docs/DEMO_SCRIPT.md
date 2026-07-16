# Three-Minute Demo Script

Target duration: **2 minutes 40 seconds to 2 minutes 55 seconds**. Record in English with clear audio. Do not use copyrighted music, show API keys, or imply that paper trades are real orders.

## Preflight before recording

1. Run `npm run test:free`.
2. For a genuine multi-provider recording, configure real credentials, set `JURY_MODE=true` and `DEMO_SAFE_MODE=true`, and run `npm run verify:jury`.
3. Start the app and create one fresh debate only after the provider verification passes.
4. Confirm in the War Room that every displayed message has an effective remote provider/model, not `local-deterministic-v1`.
5. `DEMO_SAFE_MODE=true` masks third-party provider/model labels as neutral remote routes. Use neutral visual language such as “remote model route” in the video. Do not rely on third-party logos or claim affiliation with providers.
6. Keep the browser free of bookmarks, notifications, credentials, or unrelated tabs.

## Script

### 0:00–0:16 — Problem and promise

Show the dashboard overview.

> “Most investing apps show a price and a confident signal. They do not show disagreement, risk constraints, or whether the decision was earned. The Committee is a personal-finance learning lab that makes every simulated investment decision inspectable.”

### 0:16–0:37 — Real market snapshot and desks

Show the desk selector, live status, and one market summary.

> “The app reads real market data, calculates indicators such as RSI, ATR, ADX, momentum, and volume change, and runs separate Crypto, Commodities, and Macro desks. It never sends orders to a broker — this is paper trading by design.”

### 0:37–1:12 — War Room

Open the latest verified debate and scroll through both rounds.

> “Five specialist agents analyze the same snapshot. Quant handles technical evidence, Risk can veto, Macro evaluates the trend context, Sentiment reads price and volume behavior, and Contrarian challenges the consensus. Then they debate a second time before the Chairman decides.”

Point to the provenance text beneath messages.

> “For this recording I enabled strict jury mode. There is no local fallback: if a remote model fails, the debate fails. The effective provider and model are persisted with every response.”

### 1:12–1:36 — Risk gates and honest non-action

Show the decision status, risk information, and trade table.

> “A trade only opens when weighted agreement, the Chairman, the Risk Manager, and portfolio limits all agree. A hold is not an error here; it is an explainable non-action when the evidence is weak or risk is too high.”

### 1:36–2:00 — Learning and fund simulation

Show the leaderboard and agent weights.

> “Each desk has its own capital, schedule, and watchlist. When a simulated position closes, the system records net P-and-L after fees and updates each agent’s influence based on whether its direction was correct.”

### 2:00–2:24 — Evidence, not theatre

Show Model Fingerprint, Decision Integrity Lab, and Proof Ledger.

> “The model fingerprint only counts effective providers. The integrity lab removes each vote counterfactually to test whether the decision was fragile. Finally, every debate produces a cryptographic receipt so the recorded evidence can be checked later.”

### 2:24–2:48 — Codex and closing

Show the repository README section or an uncluttered code view, then return to the dashboard.

> “I built and extended The Committee with Codex and GPT-5.6. Codex helped turn the idea into a tested Node, MongoDB, and dashboard application; I made the product decisions around paper-trading safety, provenance, and explainability. The Committee makes the uncertainty behind a financial decision visible.”

## Required recording evidence

- Audio narration in English.
- A clear working product flow, not slides alone.
- The Codex/GPT-5.6 collaboration explanation.
- A visible fresh strict-remote debate if describing a multi-provider debate.
- Total duration under three minutes.
