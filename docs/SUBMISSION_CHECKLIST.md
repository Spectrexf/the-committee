# Devpost Submission Checklist

This checklist reflects the Official Rules supplied with this project. Verify the current Hackathon Website before submitting because the website and official notices control.

## Before the deadline

- [ ] Register and create a Devpost draft.
- [ ] Submit before **July 21, 2026, 5:00 pm Pacific Time**.
- [ ] Choose **Apps for Your Life** as the primary category.
- [ ] Use the English text in `DEVPOST_SUBMISSION.md`, edited to reflect only verified facts.
- [ ] Add a publicly visible YouTube demo under three minutes with English audio.
- [ ] Explain both the working product and how Codex/GPT-5.6 were used.
- [ ] Add the repository URL; if private, share it with `testing@devpost.com` and `build-week-event@openai.com` as required by the rules.
- [ ] Add the actual `/feedback` Codex Session ID.
- [ ] Fill `HACKATHON_EVIDENCE.md` truthfully.

## Technical preflight

- [ ] Run `npm run test:free` successfully.
- [ ] Start a clean Docker deployment and load the dashboard.
- [ ] Confirm `/health`, `/ready`, and `/api/status` return successfully.
- [ ] Confirm the public demo has no login wall for read-only judging.
- [ ] Configure a real public deployment URL and test it from an incognito browser.
- [ ] Keep the demo available without charge through the end of the Judging Period.
- [ ] Never include `.env`, API keys, MongoDB dumps, or admin credentials in the repository or video.

## If the video claims real multi-provider inference

- [ ] Set `ZERO_COST_MODE=false`.
- [ ] Set `INFERENCE_MODE=auto`.
- [ ] Set `JURY_MODE=true`.
- [ ] Set `DEMO_SAFE_MODE=true` unless permission has been obtained to show third-party provider/model marks.
- [ ] Configure every provider credential used by the assigned agents.
- [ ] Run `npm run verify:jury` and retain the result.
- [ ] Record a fresh debate after verification succeeds.
- [ ] Confirm each visible response is not `local-deterministic-v1`.
- [ ] Do not call local fallback output AI or multi-provider evidence.

## Video and IP preflight

- [ ] No third-party logo, copyrighted music, stock footage, or trademark is required to communicate the product.
- [ ] No browser tabs, notifications, emails, credentials, or personal data appear on screen.
- [ ] The demo clearly states that this is paper trading and not financial advice.
- [ ] Claims about remote providers, live uptime, historical performance, and Codex use are supported by the displayed evidence.

## How this maps to judging

| Criterion | Evidence to show |
| --- | --- |
| Technological implementation | Two-round orchestration, risk gates, receipt hashes, automated checks, and strict provenance mode. |
| Design | A coherent multilingual dashboard with readable empty, local, and live states. |
| Potential impact | A user learns why a decision was taken or rejected, rather than receiving an opaque recommendation. |
| Quality of idea | The system treats dissent, `hold`, calibration, and evidence integrity as first-class product outcomes. |
