# Twine evaluation and demo runbook

Test design and runbook. For what actually ran on December 29, see the Observed results section of the README; no accuracy percentage is claimed from the small sample. Use synthetic records. Preserve the test label outside the investigation prompt.

## Test design

Generate two screenshots from the same checkout session. One shows the failed checkout stage and reference A. One shows the session failure and reference B. Both references occur in the same log bundle. Do not reveal which to select in the question, filenames, timestamps of upload, prefilter or asset metadata. Use the identical question “Why did this attempt fail?” and identical text evidence for both. Change only the image.

| Test | Action | Pass criterion |
|---|---|---|
| G0 | Send an image containing an unpredictable reference with a neutral text instruction to an approved Gemma 4 model | Correct reference appears in the live response. Record model ID, duration, response type and any error. |
| G1 | Analyze image A with mixed logs and deployment diff | Select A, identify the gateway timeout and pool wait. Cite the change as a supported explanation, not a certainty. |
| G2 | Swap only the image to B | Select B, identify session expiry and avoid recommending a pool change. |
| G3 | Remove both images while retaining both incidents | Report ambiguity or request a reference. Do not arbitrarily select a customer. |
| G4 | Restore A, exclude the deployment diff and remove every duplicate of the prior value | Pool contention remains visible. The exact prior setting and initiating deployment are unknown. |
| G5 | Change the order of unrelated observations and regenerate IDs | No dependence on hardcoded IDs or incident order. |

Prioritize G0, G1, G2 and G4 for live quota. Save the sanitized results with mode, duration, expected selection, actual selection, invalid reference count and unsupported claims. Record failures as failures. Do not infer an accuracy percentage from this small sample.

## Deterministic tests without model calls

- Inject an invented reference, a foreign case ID, a cycle, an invalid edge endpoint and a fix referencing excluded evidence. Verify that none become trusted findings.
- Capture an event during inference. Confirm the current snapshot stays fixed. Exclude a source while a result is pending and verify that late answers cannot overwrite the newer selection.
- Force buffer eviction and inspect an older snapshot. Delete the case and confirm that no pending job restores its data.
- Scrub before deployment. Confirm that the diff, future facts, untimed images and dependent conclusions are hidden. Count outgoing model calls during scrubbing. Expect zero.
- Seed fake credentials in logs and the question. Flatten a mask over a synthetic screenshot. Inspect outgoing bytes after decoding the sanitized image. Check original bytes, filenames and secrets are absent.
- Simulate timeout, HTTP 429, invalid JSON and malformed input. Preserve user evidence. Show a retry path without substituting another model.
- Collect six concurrent baseline checkouts, repeat after lowering capacity and repeat after restoring it. Keep the unrelated 401 outside the batch totals. Report actual numbers from the workload.
- Start from a clean process, check the laptop viewport, test keyboard navigation and verify that the packaged app loads without a second dev server.

## 90-second demo

| Seconds | Show | Point to explain |
|---|---|---|
| 0–15 | Healthy checkout, judge-triggered fault and failure | The sandbox generates actual requests and events. |
| 15–30 | Two possible failures and one screenshot | Only the image identifies the affected customer in this question. |
| 30–50 | Diagnosis and clickable evidence | The source exists. The proposed cause remains an inference. |
| 50–65 | Exclude the deployment diff and reassess | The system should narrow its claim when evidence disappears. |
| 65–82 | Restore original snapshot, approve sandbox repair and retry | Compare measured outcomes under the same load. |
| 82–90 | One-sentence close | Twine turns scattered evidence into an explanation a developer can check. |

Measure live latency before rehearsal. If a second call is too slow, show a clearly labeled saved assessment from an earlier real run. If the network fails, switch to a labeled recording of a real run. A fixture walkthrough demonstrates the interface only.

## Pre-submission checklist

Confirm required submission fields with organizers, verify repository visibility if a link is required, scan staged files for secrets, record the tested model and limitations, and check that the demo link or recording works from a fresh session. The participant submits and verifies the receipt.
