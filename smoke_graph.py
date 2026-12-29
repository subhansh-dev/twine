"""Local Chrome integration checks for the service map and replay. No model calls."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    t = b.new_page(viewport={"width": 1440, "height": 940}, device_scale_factor=0.75)
    t.set_default_timeout(8000)
    errors = []
    t.on("pageerror", lambda err: errors.append(str(err)))
    t.goto("http://127.0.0.1:8740")

    def click(text):
        t.get_by_text(text, exact=True).first.click()

    click("Open playground")
    click("Slow inventory")
    t.wait_for_selector("text=0/6 placed")
    click("Inspect logs")
    t.wait_for_selector(".link", state="attached")
    assert t.locator(".vertex.alert").filter(has_text="Inventory").count() == 1
    t.locator(".vertex").filter(has_text="Inventory").click()
    t.wait_for_selector(".drill")
    assert "Stock reservation timed out" in t.locator(".drill").inner_text()
    t.get_by_label("Close graph details").click()
    t.locator(".link").first.press("Enter")
    assert t.locator(".drill>button").count() > 0
    t.get_by_label("Inspect request").select_option(index=1)
    assert t.locator(".vertex").count() == 4
    t.get_by_label("Zoom out").click()
    t.wait_for_selector("text=85%")
    t.get_by_label("Replay events").press("Home")
    t.wait_for_timeout(300)
    assert t.locator(".vertex").count() == 1
    assert "Gateway" not in t.locator(".surface").inner_text()
    t.get_by_label("Replay speed").select_option("4")
    t.get_by_label("Play replay").click()
    t.wait_for_timeout(600)
    t.get_by_label("Pause replay").click()
    t.get_by_title("Return to live events").click()
    t.get_by_label("Inspect request").select_option(index=0)
    t.set_viewport_size({"width": 390, "height": 844})
    t.wait_for_timeout(600)
    assert t.evaluate("document.body.scrollWidth") <= 390
    t.set_viewport_size({"width": 1440, "height": 940})
    click("Open playground")
    click("Repair sandbox")
    click("Confirm and retry")
    t.wait_for_selector("text=6/6 placed")
    click("Inspect logs")
    click("New case")
    click("Delete and start fresh")
    t.wait_for_selector(".hero")
    assert not errors, errors
    print("Graph, inventory failure, replay, responsive width, repair passed.")
    b.close()
