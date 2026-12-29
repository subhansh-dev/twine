"""Exercise the browser demo and a real local watcher against temporary worktrees."""

import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect

from smoke_browser import CASES, HOME, smoke_page

with smoke_page(viewport={"width": 1440, "height": 960}, device_scale_factor=0.8) as t:
    t.set_default_timeout(9500)
    errors = []
    outgoing = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.on(
        "request",
        lambda req: outgoing.append(req.url) if "investigations" in req.url else None,
    )
    t.goto(HOME)

    def click(text):
        t.get_by_text(text, exact=True).first.click()

    click("Watch a workspace")
    expect(t.locator("dialog")).to_contain_text("--agent")
    click("Shared folder")
    expect(t.locator("dialog")).to_contain_text("--shared")
    t.keyboard.press("Escape")
    click("Run two-agent demo")
    finding = t.locator(".watch-finding").first
    expect(finding).to_contain_text("Likely interface mismatch", timeout=10000)
    expect(finding.locator(".cites button")).to_have_count(3)
    finding.locator(".cites button").first.click()
    expect(t.locator("dialog")).to_contain_text("session.py")
    t.keyboard.press("Escape")
    t.get_by_label("Replay events").press("Home")
    expect(t.locator("main")).not_to_contain_text("access_token")
    t.get_by_title("Return to live events").click()
    t.get_by_label("Include Agent watcher 3", exact=True).uncheck()
    expect(finding).not_to_contain_text("Likely interface mismatch")
    t.get_by_label("Include Agent watcher 3", exact=True).check()
    expect(finding).to_contain_text("Likely interface mismatch")
    t.reload()
    expect(t.locator(".hero")).to_be_visible()
    click("Resume current case")
    expect(finding).to_contain_text("Likely interface mismatch")
    click("Save case")
    t.get_by_label("Case name").fill("Two worktrees")
    click("Save locally")
    t.locator("dialog .entry").first.click()
    expect(t.locator("dialog .watch-finding")).to_contain_text(
        "Likely interface mismatch"
    )
    t.keyboard.press("Escape")
    click("New case")
    click("Delete and start fresh")
    t.wait_for_function(
        "sessionStorage.getItem('case') !== null && !!document.querySelector('.hero')"
    )
    cid = t.evaluate("sessionStorage.getItem('case')")
    with TemporaryDirectory(prefix="twine-live-") as tmp:
        api = Path(tmp) / "backend"
        web = Path(tmp) / "frontend"
        api.mkdir()
        web.mkdir()
        producer = api / "session.py"
        consumer = web / "login.py"
        log = web / "tests.log"
        producer.write_text("response = {'access_token': 'secret_sample'}\n")
        consumer.write_text("assert response\n")
        cmd = ["node", "watch.mjs", "--case", cid]
        watcher = subprocess.Popen(
            [
                *cmd,
                "--agent",
                f"Claude={api}",
                "--agent",
                f"Codex={web}",
                "--log",
                "Codex=tests.log",
            ],
            stdout=subprocess.DEVNULL,
        )
        try:
            expect(t.locator(".watch-events li")).to_have_count(2, timeout=9000)
            producer.write_text("response = {'token': 'secret_sample'}\n")
            consumer.write_text("assert response['access_token']\n")
            expect(finding).to_contain_text("Check the interface", timeout=9000)

            def check():
                return subprocess.run(
                    [sys.executable, "-c", producer.read_text() + consumer.read_text()],
                    capture_output=True,
                    text=True,
                    timeout=10,
                )

            result = check()
            assert result.returncode and "KeyError" in result.stderr
            log.write_text(result.stderr)
            expect(finding).to_contain_text("Likely interface mismatch", timeout=9000)
            t.mouse.move(0, 0)
            t.screenshot(path="worktrees.png")
            events = t.request.get(CASES + "/" + cid + "/events").json()["events"]
            assert "secret_sample" not in str(events) and str(tmp) not in str(events)
            why = subprocess.check_output([*cmd, "--why"], timeout=10).decode()
            assert (
                "Likely interface mismatch" in why
                and "session.py" in why
                and "login.py" in why
            )
            consumer.write_text("assert response['token']\n")
            assert check().returncode == 0
            with log.open("a") as f:
                f.write("PASS\n")
            expect(t.locator(".watch-events")).to_contain_text(
                "passing check", timeout=9000
            )
            expect(finding).to_contain_text("Later activity recorded")
        finally:
            watcher.terminate()
            watcher.wait(timeout=10)
    assert not errors and not outgoing, (errors, outgoing)
    print(
        "Watcher demo, replay, exclusions, two live folders, real Python failure, citations, terminal query and repair passed."
    )
