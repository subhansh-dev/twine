from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    t = b.new_page(viewport={"width": 1440, "height": 980}, device_scale_factor=0.65)
    t.set_default_timeout(7000)
    t.goto("http://127.0.0.1:8740")

    def click(s):
        t.get_by_text(s, exact=True).first.click()

    click("Open playground")
    click("Pool contention")
    t.wait_for_selector(".receipt")
    click("Inspect logs")
    t.wait_for_selector(".record")
    count = t.locator(".record").count()
    root = "http://127.0.0.1:8740/api/cases/" + t.evaluate("sessionStorage.getItem('case')")
    assert count == len(t.request.get(root + "/events").json()["events"])
    click("What if?")
    click("Compare runs")
    t.wait_for_selector("text=4 more successful orders")
    t.locator("dialog .vertex").first.click()
    t.wait_for_selector("dialog .drill")
    t.get_by_label("Close graph details").click()
    t.locator(".trial-row").first.click()
    t.wait_for_selector("dialog .vertex.alert")
    t.screenshot(path="trial.png")
    click("Inventory delay")
    click("Compare runs")
    t.wait_for_selector("text=2 fewer successful orders")
    t.keyboard.press("Escape")
    assert t.locator(".record").count() == count
    click("Open playground")
    t.wait_for_selector("text=2/6 placed")
    print("Chrome isolated control, intervention, graph and unchanged original passed")
    t.request.delete(root, headers={"x-twine": "1"})
    b.close()
