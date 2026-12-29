# Twine architecture decisions

Planning only · 29 December 2026 · Read alongside [the product spec](TWINE_SPEC.md), [delivery plan](BUILD_PLAN.md) and [evaluation plan](EVALUATION.md).

## The decision

One local process serves one investigation workspace. Live capture and imported files are ways to collect evidence for the same case. The central unit is a frozen snapshot. Every answer must be reproducible in the sense that a reviewer can see exactly what evidence was available, even if the model would answer differently on a second run.

The first complete user journey is a failed checkout, a screenshot identifying the customer, competing incidents in the logs, a supported explanation, evidence removal and a measured retry. This is the minimum route through all nine features.

## Runtime boundaries

| Boundary | Owns | Must never do |
|---|---|---|
| React + Vite + TypeScript | Local file selection, screenshot masking, selection state, SVG graph, accessible list, playback | Send the original unmasked file, handle an inference key or execute a proposed fix |
| FastAPI on loopback | Case lifetime, validation, bounded memory, sanitized snapshots, investigation job state, serving built assets | Expose the sandbox to a public network or log request bodies |
| Checkout simulator inside FastAPI | Concurrent checkout attempts, session checks, pool contention, gateway response, actual elapsed times | Pass fault controls, expected labels or repair instructions to the analyzer |
| Investigation adapter | One selected snapshot, sanitized question, approved inference transport or explicitly labeled fixtures | Read sandbox internals, prior model answers, excluded events or unselected files |
| Pydantic verifier | Schema, source lookup, relationship checks, warnings, display-safe results | Treat a valid reference as proof of causation |
| Browser inspection and replay | Source navigation, timeline, evidence comparisons and measured outcomes | Request inference on each timeline tick |

Use a single backend worker. Multiple workers would split in-memory cases. During development proxy /api through Vite. For judging serve the compiled frontend from the backend at one localhost origin. Keep GitHub publication and Cloudflare deployment outside the critical path. A publicly hosted frontend cannot simply rely on the judge having our localhost backend.

## Data flow and state

1. Browser masks selected pixels and re-encodes the screenshot. Preview the actual outgoing image. Scrub file names, text files, user questions and secrets before storing them. Recheck text at the backend. Ship only synthetic demo data.
2. Sandbox emits the same evidence records as imports. Each record gets a case-scoped immutable ID, source, sequence, optional UTC event time, receive time and optional request reference. Sequence controls polling. Event time controls replay. They serve different purposes.
3. On Analyze, freeze the selected sanitized records and assets. Save snapshot ID, cutoff, source IDs, omitted counts, question and input size. Hold referenced assets until the last associated snapshot expires. Preserve exact excerpts once. Models return IDs.
4. Run one bounded investigation in the background. Return job ID immediately. Browser polls for phase and result. On failure keep selection and previous results. No automatic provider switch or hidden fixture fallback.
5. Validate result shape and evidence references against the exact snapshot. Reject cross-case, excluded and unknown IDs. Reject cyclic graphs or invalid edge endpoints. Suppress any claim that loses its sole citation. A reading of an image always remains a model interpretation.
6. Resolve a click to the original sanitized line or image region. Show the basis of each arrow. Shared IDs support correlation. Label inferred causes separately. No numerical confidence percentages.
7. Excluding evidence creates a new selection revision. Reassess from scratch. Restore the prior assessment by snapshot ID with a visible history label. Never present an earlier assessment as newly generated.
8. Repair uses a fixed local operation only after confirmation. Rerun the same workload and show successes, timeouts and elapsed time from both runs. Preserve the original case.

### State invariants

- A case can collect new events while a frozen assessment is visible. Show a new-events count. A new event never changes prior evidence.
- Investigation phases are queued, preparing, awaiting provider, verifying, complete or failed. Ignore stale responses for the active view. Retain them under their originating snapshot only.
- One active job per case. Disable duplicate requests. Bound total live storage and expire idle cases. Delete cancels pending work, clears assets and prevents late responses from resurrecting a case.
- At historical cutoff T, hide every later event, untimed attachment and dependent conclusion. Show retrospective replay explicitly. A genuine historical analysis requires a new snapshot containing only information available by T.
- Source visibility and source inclusion are different. Hiding a log stream filters the view. Only explicit exclusion changes the next investigation.

## Integration details

Follow sections 5–7 of TWINE_SPEC.md for the wire contract. Add these clarifications before implementation.

| Decision | Rationale |
|---|---|
| One stable family of evidence IDs, including images | An image reference resolves to the sanitized asset record through the same case-scoped lookup as a log line. |
| Fresh prompt per assessment | Prevent excluded evidence from returning through chat history, cached summaries or file names. |
| Fixed event window, bounded by bytes as well as counts | Avoid one giant line consuming the entire input. State omissions in the UI. Reject oversized decoded images before rendering. |
| Separate control and observation objects | A judge can change the fault while the model receives only emitted records. |
| Adapter with explicit fixture and live modes | Exercise every UI and validation path without provider access. Fixtures never count as a live model test. |
| No infrastructure dependencies beyond the local process | SQLite, Redis, queues, WebSockets and a second deployment target add no essential capability for one session. |

## Model validation

The [event rules](https://hackcember.pages.dev/) require Gemma 4 via the official Google API with text and images.

At implementation time, confirm the exact eligible endpoint, available Gemma 4 model IDs, screenshot support and [active project limits](https://ai.google.dev/gemini-api/docs/rate-limits). Treat the 26B candidate in the spec as untested. Test a synthetic image with a random short reference absent from the accompanying text. Require correct extraction before integrating the full prompt. Validate JSON locally even if the service supports schema enforcement. Do not depend on raw reasoning streams, function calls or a specific quota.

## Cut list

Defer multiple deployment targets, persistent accounts, external telemetry collectors, additional database engines, automated production repair, third-party integrations and long-term incident memory. Keep the nine workflows in the minimum forms defined in BUILD_PLAN.md.

