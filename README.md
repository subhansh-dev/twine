# Twine

[![React](https://img.shields.io/badge/React-19-010103?style=flat-square&logo=react&logoColor=61DAFB)](#)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-010103?style=flat-square&logo=typescript&logoColor=3178C6)](#)
[![Vite](https://img.shields.io/badge/Vite-8-010103?style=flat-square&logo=vite&logoColor=FFD62E)](#)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.170-010103?style=flat-square&logo=fastapi&logoColor=009688)](#)
[![Python](https://img.shields.io/badge/Python-3.13-010103?style=flat-square&logo=python&logoColor=FFD43B)](#)
[![Node](https://img.shields.io/badge/Node-24-010103?style=flat-square&logo=nodedotjs&logoColor=5FA04E)](#)
[![Gemma 4](https://img.shields.io/badge/Google%20Gemma-4-010103?style=flat-square&logo=google&logoColor=white)](#)
[![Tests](https://img.shields.io/badge/tests-27%20backend%20%C2%B7%20Node%20%C2%B7%20Chrome-010103?style=flat-square)](#)
[![Status](https://img.shields.io/badge/status-hackathon%20prototype-010103?style=flat-square)](#)

**Two agents. One timeline.** Twine watches coding workspaces, flags conflicting edits and links failures to the changes that may explain them. The live watcher runs locally without model calls. Twine also supports screenshots, imported evidence, a checkout playground and optional Gemma 4 investigations. This is a single-user hackathon prototype.

Start with **Run two-agent demo** for a labeled simulation or **Watch a workspace** for the real local CLI. See the [watcher setup and judge walkthrough](WATCHER.md) and [live workspace test](demo/worktrees.png).

| Homepage | Agent timeline |
| --- | --- |
| ![Twine homepage](demo/home.png) | ![Two-agent timeline](demo/worktrees.png) |
| **Checkout investigation** | **Service map** |
| ![Live diagnosis](demo/live-investigation.png) | ![Service map](demo/service-map.png) |

More screenshots: [counterfactual experiment](demo/counterfactual.png), [GitHub commit preview](demo/github.png), [mobile layout](demo/mobile.png).

## Run on Windows

Install Python 3.13, Node 24 and npm. In PowerShell from this directory run:

~~~powershell
.\Start-Twine.ps1
~~~

Open [Twine](http://127.0.0.1:8740). The launcher creates a virtual environment as needed, installs the Python requirements, installs npm packages on first use, builds the TypeScript app and serves it locally. After a dependency change use npm.cmd ci. Stop with Ctrl+C.

Google credentials are read by the backend from GEMINI_API_KEY or, if absent, GOOGLE_API_KEY. To enter a different key with hidden input use the launcher's -PromptKey option. No key belongs in frontend configuration, Git or a screenshot. Rotate any key pasted into a chat. The launcher does not persist a prompted key. Use -Port 8741 if the default port is occupied. Keep the service on loopback with one worker.

### Fast restart after installation

~~~powershell
npm.cmd run build
.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8740 --no-access-log
~~~

## Demonstrate an incident

1. Press P and run **Healthy batch**. Check the measured successes. Select **Pool contention** to lower simulated capacity from eight to two. Six requests compete for a resource with a 100 ms acquisition deadline and a 250 ms hold. A separate expired-session request is outside the six.
2. Pick a 504 customer screen. The sample screen is rendered from that request's measured result. Review it, draw opaque masks if needed, then choose **Add to case**. To use your own data, drop a file, paste an image or select **Paste logs**.
3. The local request map matches exact identifiers. Its links are correlations. Use the checkboxes to exclude records, or click a source chip to toggle a whole stream. A search filter changes visibility only.
4. Select **Analyze**, inspect the outgoing preview and send it. The backend uses Google's generateContent REST endpoint. Switch explicitly between Gemma 4 26B and 31B in the header. Neither alternative providers nor generated demo answers are available.
5. Open the source chips on the evidence path. A check indicates a real reference in the submitted snapshot. Neither the referenced text nor the model's reading of a screenshot proves causation.
6. Exclude the deployment and reassess. Compare the reports. Return to the playground, confirm **Repair sandbox**, and compare the new batch with the previous one. This resets only the local test settings. A suggested fix is never executed.
7. Drag the replay slider to inspect dated events. A historical selection hides untimed records and reports that rely on later evidence. Reset to see all current evidence. **New case** deletes the server-side case. Exported reports include sanitized source data, including images.

## Live ingest

From the local workspace tab, session storage holds the case ID under case. A local producer can POST JSON to /api/cases/{case_id}/events with Content-Type application/json and X-Twine set to 1. Put a source name in source and newline-delimited text in text. Include an ISO timestamp with timezone and a request_id field for reliable ordering and matching. Undated records remain untimed. For example:

~~~json
{"source":"gateway","text":"2026-12-29T08:30:00Z request_id=R102 upstream timeout"}
~~~

The optional watcher runs separately as `node watch.mjs` and posts to the same local API. The browser polls for records. Each source has a 2,000-event rolling window. Imports are limited to 1 MiB of text and 2,000 characters per line. Up to two images per live case, each up to 3 MiB and 12 MP. The outgoing text budget is approximately 36 KB with metadata. Deselect unrelated events if a selection is too large.

## Trust and failure boundaries

- Use synthetic evidence. The browser masks common text patterns and re-encodes images after manual masking. Rules can miss secrets. Source content is held in local memory until expiry or deletion. A submitted snapshot goes to Google. Removing a live image does not erase previous snapshots or recall provider requests.
- The local UI persists the case identifier in tab session storage. Reload returns to the homepage while the case stays loaded in the session; choose **Resume current case** to reopen it. Unsent drafts and exclusions are not restored, so verify your selection after refresh. New live events arriving after the initial load open the workspace automatically; clicking the Twine logo replays the intro and returns home. Up to five recent investigation jobs are retained. Cases expire after 30 minutes of inactivity or a process restart.
- This is a loopback app without user accounts. Do not bind to a public address or expose with a tunnel. Avoid sensitive files even on shared machines.
- A 503 can trigger two retries with increasing delays. A 429 surfaces the quota error. A timeout leaves evidence in place. Stop cancels local waiting but cannot recall a submitted request. A provider outage leaves import, request matching, replay and sandbox tests available. Wait or choose the other Gemma 4 model explicitly.
- Treat model output as a hypothesis. Check citations and test changes in isolation. No production remediation is supported.

## Tests

~~~powershell
npm.cmd test
npm.cmd run build
~~~

`npm test` runs the backend suite with pytest and the window-selection and filesystem watcher tests in Node. The backend tests cover the checkout workload, ingestion and limits, redaction, snapshot eviction, verification and quarantine, provider retry and quota handling, GitHub previews, experiments and the local HTTP contract.

With Chrome installed and the server running at port 8740, install Playwright in your test Python environment. Run python smoke.py for local browser checks. Run python smoke.py --live only to send synthetic data to Google. The browser test exercises error recovery too. The printed live outcome must be checked separately from the browser pass.

See [architecture](ARCHITECTURE.md), [product specification](TWINE_SPEC.md) and [evaluation scenarios](EVALUATION.md) for design context. The operation and limits above describe the implementation.

## Observed results on December 29

- The [home screen](demo/home.png) and [live diagnosis](demo/live-investigation.png) are screenshots from Chrome. The diagnosis is a real Gemma 4 26B response to synthetic evidence, not preloaded app data.
- A full checkout investigation including a customer screen took about 95 seconds in one successful browser run. It matched the 504 to the right request and cited the 8-to-2 pool change. In a separate synthetic trial with the diff removed, 26B reported the pool timeout without asserting the change in its summary or evidence path (49.3 s).
- In a later paired live test, Gemma 4 matched the checkout timeout (504, 132.9 s) and expired session (401, 97.7 s) to different request IDs. The logs and question stayed the same. Only the screenshot changed. This demonstrates two successful matches, with no broader accuracy claim.
- The latest no-image ambiguity test timed out, and the repeat without the deployment diff returned HTTP 503. Both are inconclusive. The earlier missing-diff result above remains a single observation. The inventory diagnosis is also unverified live.
- A clean Windows checkout installed the locked dependencies, passed all 27 backend tests and the Node window-selection check, built the production app and served the root page. The Starlette test client emits an HTTPX deprecation warning.
- The Chrome checks cover checkout, image selection, replay, repair, case reset, history, isolated experiments, public commit import, keyboard inspection and a large preview. The report comparison and export test uses intercepted responses inside `test_ui_flow.py`. No browser mocks are bundled with Twine.
- For an optional live test use .venv/Scripts/python.exe check_live.py timeout session missing ambiguous. This sends four synthetic trials through Google with retries. Running all four together reuses the same text evidence for comparison. Inspect the printed references and outcomes. The test is not an accuracy benchmark.

## Service graph and replay update

- **Service map** draws a directed link between consecutive observations with the same request ID. It uses UTC order for timed rows and insertion order for ties and undated rows. Standalone sources have no observed request link. Orange highlights error words and 4xx/5xx codes, including the extra 401 in the pool test. This count is a clue, not a measured outage rate.
- Pick a request to isolate its route. Select a node or an arrow to open the underlying records. The map limits the layout to 24 vertices and 72 edges. Zoom or pan by scrolling. [View the map](demo/service-map.png).
- Scrubbing pins the available dated events. Each tick represents a selected event, and tall orange ticks flag possible errors. Marks beyond the playhead are hidden during replay. Playback speeds range from 0.5× to 4× in event steps. Return to live to see new arrivals and untimed screenshots again.
- **Gemma path** becomes available after an assessment with cited steps. It shows the interpretation from that snapshot, including cited alternatives when supplied. The service map is local and never generates diagnoses.
- **Slow inventory** sends six requests through a 320 ms simulated reservation with a 150 ms deadline. Compare it to **Pool contention** in separate cases. Both return a 504, but only the latter reaches the database. Use Repair sandbox to restore the baseline and rerun the batch.
- **Report.md** downloads a Markdown incident review. It includes the question, findings, hypotheses, citation references, suggested change when available, and source text. Image bytes are left out. Review sensitive content before sharing.
- Run python smoke_graph.py with Chrome and the local service running. All three local Chrome flows passed at the time of that update. The separate live inventory trial reached the provider timeout, so its Gemma diagnosis remains unverified. To repeat just that trial, run .venv/Scripts/python.exe check_live.py inventory.

## History, Incident DNA, experiments and commit evidence

**Local history.** Select evidence and choose Save case. An exact selection in live view also includes the displayed assessment when it matches. Other selections save evidence only. Open History to search, inspect a read-only graph, export a saved report or permanently remove an archive. Starting a new live case does not delete your saved copies. Archives include selected sanitized images. They are stored in IndexedDB without separate encryption, scoped to the same browser profile and origin (including port). Anyone with access to that profile can read them. Clearing site data, private browsing and storage eviction can remove them. Keep synthetic data in the demo.

**Incident DNA.** Reproduce a pool timeout in a fresh case after saving one. The comparison uses sets of source names paired with normalized error text. It removes common timestamps, request identifiers and variable durations, then ranks by shared signatures divided by distinct signatures across both sets. Inspect the matching lines in History. A shared 504 alone does not prove the cause. Comparisons run in the browser. Archived cases are never automatically sent to Gemma.

**What if?** In the playground trigger Pool contention, inspect logs and open What if? Change the pool from two to eight. The backend runs a fresh control and a fresh variant, each with six orders, changing one chosen setting. Choose either row to inspect its isolated event graph. Repeat with Slow inventory and try a larger pool. It should not fix an inventory deadline. The extra 401 is excluded. This feature measures the checkout simulator only, does not modify active evidence and makes no predictions about arbitrary production changes. [Comparison screenshot](demo/counterfactual.png).

**GitHub.** Open GitHub and paste a public commit URL with its full SHA, for example [this public sample](https://github.com/octocat/Hello-World/commit/7fd1a60b01f91b314f59955a4e4d4e80d8edf11d). Twine calls the [GitHub commit API](https://docs.github.com/en/rest/commits/commits#get-a-commit) with no credentials. Preview the patch, select files and review the text before adding it. The commit time is not the deployment time. Only the first response page and available text patches are offered. The fetch limit is 2 MiB. Patch excerpts are limited to 300 lines of 1,750 characters each. The investigation input budget still applies. Review for secrets before analysis. [Preview screenshot](demo/github.png).

The Chrome checks use a running server, Chrome and Playwright in the Python environment running these scripts. The analysis controls must be enabled for the preview tests. Only `smoke_github.py` needs a public GitHub request. This sequence never submits evidence to a model.

~~~powershell
foreach ($check in 'smoke_watcher.py','smoke.py','smoke_graph.py','smoke_experiment.py','smoke_history.py','test_ui_flow.py','smoke_release.py','smoke_github.py') {
    python $check
    if ($LASTEXITCODE) { throw "Failed $check" }
}
~~~

## Investigation progress, comparison and list view

- A running assessment reports its actual phase: preparing the frozen snapshot, awaiting the provider, validating citations, complete or failed. Stopping cancels local waiting but cannot recall a request that already reached Google.
- Verification quarantines steps that cite unknown, cross-case or excluded evidence and shows a warning; only verified steps remain, and a report that loses steps is downgraded to uncertain. If the leading explanation loses its evidence, the result becomes insufficient and the proposed fix is suppressed.
- After a reassessment, the report shows the previous and current conclusions side by side (stacked on narrow screens) with the support change and the evidence removed since the prior snapshot.
- The service map can switch to an ordered **List** view of the same records. Flagged rows carry a text cue as well as colour, so the map stays usable without colour or with a keyboard.
- The evidence rail adds a UTC time range, pause/resume live display, eviction notices, source counts and a paged record list. Filters change visibility only; checkboxes and source chips change what is sent.

## Costs, quotas and hosting

- Twine calls Google's `generateContent` endpoint once per assessment, plus at most one format-repair retry and up to two retries on HTTP 502, 503 or 504. Polling, replay, request matching, history, Incident DNA, the sandbox and What-if runs make no provider calls.
- Cost and rate limits come from the Google AI Studio project behind the key. Check the official [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) and [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) for the active Gemma 4 tier. Twine surfaces 429 responses with the provider retry delay and a short server-side cooldown; it does not promise free or unlimited inference.
- Running locally has no hosting cost beyond the API: FastAPI serves the built frontend on `127.0.0.1:8740` with in-memory storage. No Cloudflare deployment, database, telemetry agent or external account is required, and a public deployment is not configured.

## Deviations from the specification

- **Visual direction.** The interface uses a warm paper base (`#faf9f6`), ink (`#171613`), one orange accent (`#f64c20`), Geist and IBM Plex Mono instead of the spec's black base, cyan accent and glass panels.
- **Entry point.** The homepage leads with **Run two-agent demo** and **Watch a workspace**. The checkout playground and evidence import remain available. Refreshing the page returns to the homepage while the case stays loaded in the session; **Resume current case** reopens it. Clicking the Twine logo replays the intro and returns to the homepage.
- **Model contract.** Gemma returns `steps` and `alternatives` with evidence references instead of separate hypothesis and graph node IDs. The verifier maps short aliases to snapshot IDs and checks every reference, relationship and enum; typed links come from shared request IDs and image readings.
- **Layout.** The frontend lives in `src/` and the backend is a flat `backend/` package (`evidence.py`, `ingestion.py`, `investigation.py`, `github.py`) instead of the suggested `frontend/` and split module layout.
- **Environment.** Variables are read from the process environment or prompted by `Start-Twine.ps1 -PromptKey`; no `.env` file is loaded. `.env.example` documents the variable names only.

License: MIT is recommended for the original code, subject to owner approval. Until a license is chosen, `package.json` declares `UNLICENSED`.
