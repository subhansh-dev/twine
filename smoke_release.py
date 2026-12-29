"""Offline browser contract. No inference or third-party requests."""

from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    page = b.new_page(viewport={"width": 1366, "height": 820}, device_scale_factor=0.72)
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8740/")
    page.wait_for_selector(".hero")
    page.wait_for_function("sessionStorage.getItem('case') !== null")
    root = "http://127.0.0.1:8740/api/cases/" + page.evaluate(
        "sessionStorage.getItem('case')"
    )

    def ingest(data):
        r = page.request.post(
            root + "/events",
            headers={"x-twine": "1"},
            data={"source": "Gateway", "text": data},
        )
        assert r.ok

    def click(label):
        page.get_by_text(label, exact=True).first.click()

    try:
        ingest(
            "2026-12-29T11:19:10Z req:A12 order placed\n2026-12-29T11:19:12Z req:A13 504 Gateway timeout"
        )
        page.wait_for_selector(".record")
        click("Pause live")
        ingest("2026-12-29T11:19:14Z req:A14 new record")
        page.wait_for_timeout(1800)
        expect(page.locator(".record")).to_have_count(2)
        click("Resume live")
        expect(page.locator(".record")).to_have_count(3)
        click("List")
        expect(page.locator(".flow-list .flag")).to_have_count(1)
        page.locator(".flow-list .flag").press("Enter")
        expect(page.locator("dialog")).to_contain_text("Gateway timeout")
        page.keyboard.press("Escape")
        marks = page.locator(".track path").last
        assert marks.get_attribute("d")
        page.get_by_label("Replay events").press("Home")
        expect(page.locator(".flow-list li")).to_have_count(1)
        expect(marks).to_have_attribute("d", "")
        expect(page.locator(".flow-list")).not_to_contain_text("Gateway timeout")
        page.get_by_title("Return to live events").click()
        ingest("healthy\n" * 1200)
        page.wait_for_selector("text=Show more records")
        click("Analyze")
        expect(page.locator("dialog")).to_contain_text("records omitted")
        expect(page.locator(".review").last).to_contain_text("Gateway timeout")
        page.keyboard.press("Escape")
        assert not errors, errors
        print("Pause, resume, list, keyboard, cutoff and large preview passed")
    finally:
        page.request.delete(root, headers={"x-twine": "1"})
        b.close()
