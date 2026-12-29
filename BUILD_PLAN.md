# Twine build plan

Planning baseline at 10:57 AM IST, December 29. [MLH schedule](https://events.mlh.com/events/15996-hackcember-26-x-parul-university) lists lunch 1:00–1:45 PM and code freeze 3:50 PM. That left 248 working minutes excluding lunch at the baseline. The earlier six-hour estimate no longer fits. These are targets, not completed milestones. Recalculate after discussion. Preserve the submission buffer.

## Before coding

- Confirm the on-site submission link, required artifacts, permitted coding assistance and any revised cutoff.
- Run the provider checks in [Architecture](ARCHITECTURE.md). A fixture prototype is useful for development but does not meet the live model requirement.
- Workspace check found Python 3.13.13, Node 24.14.1 and npm 11.17.0. No Git repository existed. No packages or API capabilities were tested.
- Working defaults are a Windows-local demo, synthetic data and one checkout case. No public deployment or external submission without authorization.

## Time boxes

| IST | Build increment | Exit test |
|---|---|---|
| 11:05–11:25 | Set up local app, case contract, labeled fixture adapter and live image probe | One case opens. A screenshot reference can be inspected. Record live status honestly. |
| 11:25–12:00 | Sandbox and live capture | Six baseline requests succeed. Under contention some time out. A separate session fails with 401. |
| 12:00–12:30 | Sanitization, screenshot import, snapshots | Preview a masked image, freeze mixed evidence and inspect what would leave the app. |
| 12:30–1:00 | Investigation adapter, validation and simple evidence list | End-to-end result or explicit provider blocker. A fabricated reference cannot appear as verified. |
| 1:00–1:45 | Scheduled lunch | Preserve working state before leaving. |
| 1:45–2:20 | Graph, inspector and alternative hypotheses | Select a node, inspect evidence, remove the diff, reassess and compare. |
| 2:20–2:45 | Replay, fix proposal, safe repair and retry | Earlier frames hide later facts. Display actual recovery counts. |
| 2:45–3:10 | Acceptance checks and narrow fixes | Run [evaluation cases](EVALUATION.md), record failures, verify clean restart. |
| 3:10–3:25 | Documentation and rehearsal | Capture one honest fallback recording. Check all required fields and links. |
| 3:25–3:50 | Submission reserve | No new features. Leave time for upload and confirmation by the participant. |

## Nine-feature minimum

1. Live Intelligence — poll a single local workload emitting several source streams.
2. Forensic Investigation — import one redacted screenshot and pasted logs or a diff into the same case.
3. Causal Graph — lay out a short SVG path with clickable evidence. Use a stacked list when space is tight.
4. Evidence Verification — validate all references, warn on gaps and distinguish existence from inference.
5. Chaos Playground — one contention control plus a separate expired-session distractor.
6. Hypothesis Engine — leading cause, alternative, contradiction, missing evidence and a fresh reassessment.
7. Time Travel — step or scrub by event. No animation engine required.
8. Fix Intelligence — one supported proposal with risk, rollback, confirmation and measured retry.
9. Secret Shield — local text redaction, manual screenshot masking and outgoing preview. Restrict demonstration to synthetic data.

## If the start slips

- Up to 20 minutes: combine setup with sandbox scaffolding and use a single static graph layout.
- 20–60 minutes: use a fixed sample checkout, a single upload area, button-based replay and a compact inline comparison. Drop decorative motion and separate navigation screens.
- More than 60 minutes: prioritize one working live multimodal diagnosis, real references and the missing-evidence test. Explicitly report unfinished features. Do not spend the submission reserve or describe fixtures as model output.
- If live access remains blocked, proceed only with local work after the user approves coding. Escalate the event constraint to organizers promptly.

## Handoff

Read [TWINE_SPEC.md](TWINE_SPEC.md) for product behavior. Follow the architecture for implementation boundaries and this plan for timing. Keep a record of what actually ran. The first completion checkpoint is a working evidence-to-result path before design polish.

