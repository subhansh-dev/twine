"""Use an isolated Chrome profile. No network calls to the model."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    context = browser.new_context()
    t = context.new_page()
    t.set_default_timeout(6000)
    root = "http://127.0.0.1:8740/"
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))

    def click(text):
        t.get_by_text(text, exact=True).first.click()

    def fault():
        click("Open playground")
        click("Pool contention")
        t.wait_for_selector(".receipt")
        click("Inspect logs")
        t.wait_for_selector(".vertex.alert")

    t.goto(root)
    fault()
    click("Save case")
    t.get_by_label("Case name").fill("Pool incident A")
    click("Save locally")
    t.wait_for_selector("text=All snapshots")
    t.keyboard.press("Escape")
    click("New case")
    click("Delete and start fresh")
    t.wait_for_selector(".hero")
    t.reload()
    t.wait_for_selector("text=History (1)")
    fault()
    click("Incident DNA · 1 similar")
    t.locator(".entry").first.click()
    t.locator(".signature").nth(1).wait_for()
    t.wait_for_selector("dialog .vertex")
    click("Delete snapshot")
    click("Permanently delete")
    t.wait_for_selector("text=History (0)")
    t.keyboard.press("Escape")
    t.reload()
    t.wait_for_selector(".record")
    assert t.get_by_text("History (0)", exact=True).is_visible()
    assert not errors, errors
    print("Save, new case, reload, signatures, read-only graph, delete passed.")
    browser.close()
