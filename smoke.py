"""Browser smoke test on localhost. Pass --live explicitly to send synthetic demo data to Gemma."""

import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    t = b.new_page(viewport={"width": 1440, "height": 940}, device_scale_factor=0.65)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.set_default_timeout(7000)
    t.goto("http://127.0.0.1:8740/")

    def click(txt):
        t.get_by_text(txt, exact=True).first.click()

    t.wait_for_selector(".lit")
    t.wait_for_timeout(650)
    t.screenshot(path="home.png", full_page=True)
    t.set_viewport_size({"width": 390, "height": 844})
    t.screenshot(path="mobile.png", full_page=True)
    assert t.evaluate("document.body.scrollWidth") <= 390
    t.set_viewport_size({"width": 1440, "height": 940})
    click("Open playground")
    click("Healthy batch")
    t.wait_for_selector("text=6/6 placed")
    click("Pool contention")
    t.wait_for_selector(".receipt")
    t.locator(".receipt").first.click()
    click("Add to case")
    t.wait_for_selector(".record img")
    t.screenshot(path="case.png")
    click("Analyze")
    t.wait_for_selector(".review img")
    if "--live" in sys.argv:
        click("Send to Gemma 4")
        t.wait_for_selector("article,.err", timeout=170000)
        print(
            t.locator("article,.err")
            .first.inner_text()[:500]
            .encode("ascii", "replace"),
            flush=True,
        )
        t.screenshot(path="result.png", full_page=True)
    else:
        t.keyboard.press("Escape")
    t.get_by_label("Play replay").click()
    t.wait_for_selector("text=untimed uploads hidden")
    assert not t.locator(".record img").count()
    t.get_by_title("Return to live events").click()
    click("Open playground")
    click("Repair sandbox")
    click("Confirm and retry")
    t.wait_for_selector("text=6/6 placed")
    click("Inspect logs")
    click("New case")
    click("Delete and start fresh")
    t.wait_for_selector(".hero")
    assert not errors, errors
    print("Browser smoke passed")
    b.close()
