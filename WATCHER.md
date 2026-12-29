# Two agents. One timeline.

## A 30-second answer for judges

> Twine observes the files and test output the team chooses to share. We assign each coding agent its own working folder, take an initial snapshot, then compare changes roughly once a second. When one workspace removes a response field and another reads it, Twine flags a possible conflict. A test failure naming that field strengthens the explanation. The team can inspect each supporting event, rewind the timeline or read the finding from a terminal.

**What can we prove?** We know which folder changed and which selected log recorded a failure. Assigning each agent a separate worktree gives us useful attribution. A person or formatter editing that worktree gets the same label. Two agents editing a single folder are shown as **Unattributed**. Twine never reads prompts, chat history or private agent state.

**Where does Gemma fit?** The live watcher uses deterministic local rules. The optional Gemma investigation is separate and requires explicit review of the evidence. The watcher, timeline and terminal query work without a model response. There is no MCP server and no automatic code repair.

## Show it in under a minute

1. On [Twine](http://127.0.0.1:8740/), choose **Run two-agent demo**. This is a labeled simulation of two worktrees. It uses the same detector as the live watcher and sends no model request.
2. Show the API change from `access_token` to `token` and the second workspace still reading `access_token`. Select the three citations to inspect the edits and failure.
3. Scrub back to event 4. The diagnosis disappears. Advance to 5 to see the conflict, then 7 for the explanation tied to the failure.
4. Return to live and uncheck the producer edit. Its dependent finding disappears. Restore it and use **Save case** for a read-only copy in History.

For a real demonstration, [this screenshot](demo/worktrees.png) comes from two local test folders, a running Node watcher and an actual Python KeyError. The labels represent the folders in that test. No real coding agent was invoked.

## Set up real folders

Twine must be running on this computer. Use Node 24. From the homepage choose **Watch a workspace**, or choose **Watcher** inside a case. Copy the command containing your current case ID. Run it in PowerShell from the Twine project directory after replacing the two sample paths. The folders must be distinct and cannot contain each other. Pick one folder per agent in the same project. Separate Git worktrees work well, but Git is optional.

~~~powershell
node watch.mjs --case CASE_ID --agent "Claude=../backend-worktree" --agent "Codex=../frontend-worktree" --log "Codex=tests.log"
~~~

Start before the agents edit files. The initial scan is a baseline. Test logs are optional, must end in .log and are relative to the corresponding workspace. The watcher reads only new, newline-terminated output. It never starts your tests. For example, from the Codex worktree, a project with an npm test command can append UTF-8 output using PowerShell 7.

~~~powershell
npm.cmd test 2>&1 | Tee-Object -FilePath ./tests.log -Append
~~~

To watch a single shared project without asserting authorship, use the shared mode. In another terminal, an agent or developer with local case access can ask for the latest recorded finding and the supporting records. The query reads the server's latest watcher session, regardless of browser replay and checkbox selections. It does not send prompts to a model.

~~~powershell
node watch.mjs --case CASE_ID --shared "../project" --log "Unattributed=tests.log"
node watch.mjs --case CASE_ID --why
~~~

**Ctrl+C** stops collection. **Pause live** freezes only the browser display. A running watcher keeps its case active. Stop the watcher before starting a new case. Case deletion or a server restart invalidates the ID. In-memory cases eventually expire without activity. Keep case IDs private. The local case API has no user accounts.

## How the detector works

- The CLI checks modification metadata and reads changed supported source files. It compares the previous and current text locally, records the changed line span and extracts a bounded set of dictionary or object keys and property reads. It tracks creations, modifications and deletions. A rename can appear as a deletion and a creation.
- Two workspaces changing the same relative path with different results can trigger an overlap warning. For matching baselines the line spans must intersect. For different baselines Twine requests a version comparison. It never runs a merge.
- A removed key paired with a read in another workspace raises a possible interface conflict. If a monitored log subsequently names that field in a failure, the automatic finding references both edits and the error. Unmatched errors get a weaker finding. Subsequent activity is flagged for review. A passing check alone does not establish that the incident is resolved.
- These rules use the latest changes per file over five minutes, with up to 250 recent edits and 100 active signals. They inspect identifier patterns, without full language parsing or data flow analysis. A common field name can match unrelated components. Edits never observed by the watcher cannot be reconstructed.
- Scans occur roughly one second apart plus scan and delivery time. The browser polls separately. All edits observed in a scan are processed before its log lines. Times are UTC observation times. Within one scan the exact ordering of concurrent writes is unknown. Rapid intermediate saves can be missed.
- The watcher only contacts the local Twine case API. It transmits concise event summaries with relative paths, labels, selected identifiers, error categories and references. Raw source and log lines stay in the watcher process. Even identifiers and file names can be sensitive. Use trusted, non-sensitive projects. Hidden folders, dependency directories, many generated files and symbolic links are skipped. This is not a sandbox for hostile repositories.
- Watch up to eight folders with up to four explicit log files per folder. Each workspace is bounded to 5,000 eligible files, 32 MiB of source and 256 KiB per file. Use narrower folders for large projects. The log reader checks at most 64 KiB and 200 lines per poll per log, with a 2,000-character line limit. Twine keeps 2,000 watcher events in its rolling stream and displays the newest 80 for the chosen run above the full evidence list.

## Reproduce the real test

With Twine running locally, Chrome installed and Playwright in your test Python environment, run `python smoke_watcher.py`. It creates two temporary directories, starts the actual CLI and introduces incompatible Python changes. It checks browser citations and terminal output, repairs the consumer and reruns the failing check. Its browser case and temporary files are released afterward. The test never touches your project source files or calls a model.
