# Twine · Two-minute demo

**Memory cue** — Two agents → one missing field → rewind → Gemma reads a screenshot → test the fix.

## Before the timer

- **Tab 1** — Open [Twine](http://127.0.0.1:8740/) in a fresh tab. Leave the homepage visible with **Run two-agent demo** enabled.
- **Tab 2** — Open the [saved Gemma 4 result](demo/live-investigation.png) in the browser. Zoom in on the right-hand column so the model name, conclusion and numbered evidence path are legible. This is an earlier live model response to synthetic checkout evidence. Never present it as a new response.
- **Tab 3** — Open Twine in another fresh tab by typing its address. Avoid duplicating Tab 1, since duplication can copy case state. Choose **Open playground → Pool contention → Inspect logs → What if?**. Leave **Connection pool** selected with the control at 2 and the test value at 8. Keep **Compare runs** ready.
- Return to Tab 1. Share the browser window, hide notifications and rehearse once. If recording, label Tab 2 “Earlier Gemma 4 run · synthetic checkout”. Keep the final five seconds clear.

## Script

### 0:00–0:13 · The problem

**Show** the homepage. Click **Run two-agent demo** near the end of this line.

> Two coding agents finish a login feature. Both say they’re done. Nobody can log in. Where do you look first?

### 0:13–0:34 · Watch the edits

**Show** the timeline. The newest entry is on top. Point to the Claude edit, the Codex edit and the test failure, in that order.

> This is Twine. In this simulation, Claude renames access token to token. Codex still reads the old field. Then the login test fails. Twine brings those three events together and flags a likely interface mismatch.

### 0:34–0:55 · Make the explanation disappear

**Show** citation **#3**. Open it, point to the changed keys and press Escape. Click the middle of the replay slider to reach **4 of 7**. Press Right Arrow once to reach **5**, then End to reach **7**.

> Here’s the field change. Watch what happens when I rewind. At four, we have two edits. At five, a possible conflict. At seven, a failing test backs up the diagnosis.

### 0:55–1:10 · Explain the watcher

**Show** the circular reset button to return to live. Open **Watcher** and point to the two folder labels. Do not copy or run commands on stage.

> Each agent gets a labeled working folder. Twine checks those folders about once a second and reads selected test logs. These checks run locally.

### 1:10–1:35 · Show what Gemma actually did

**Switch** to Tab 2. Point to the summary and steps 1, 3 and 4. Pause on the matching request ID.

> What if the clue is a screenshot? In this earlier checkout investigation, Gemma 4 read the request ID from the image, matched it to a timeout in the logs, and identified a database pool change from eight connections to two. Each step cites its evidence.

### 1:35–1:51 · Test the proposed fix

**Switch** to Tab 3. Click **Compare runs**. Read the actual counts. The expected result is 2 of 6 versus 6 of 6.

> Let’s test that in the sandbox. Same six orders, changing only the pool size. Two succeeded before. With eight connections, all six succeeded.

### 1:51–1:55 · Close

**Hold** on the two comparison bars.

> Two agents. One timeline. An explanation you can test.

**1:55–2:00** — Stop speaking. Leave the result on screen.

## If something goes wrong

- If behind schedule, skip opening Watcher. Say “Each agent gets a labeled folder, and Twine watches the files and test logs locally.”
- If the counts differ, report the numbers on screen. If there is no improvement, say the experiment did not support the hypothesis.
- If the browser fails, use the [real watcher test](demo/worktrees.png) and [saved comparison](demo/counterfactual.png). Label them as earlier tests. The watcher screenshot came from two test folders and a real Python failure, with agent names used as folder labels.
- If asked about attribution, explain that human edits and formatters inherit the folder label. Changes to a shared folder remain unattributed. Very fast edits between samples can be missed.
- If asked whether Gemma monitors every edit, explain that the watcher uses local rules. Gemma handles a separate, user-reviewed investigation. A valid citation establishes that evidence exists, not that a conclusion is certain.
