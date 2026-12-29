from smoke_browser import CASES, HOME, smoke_page

with smoke_page(viewport={"width": 1440, "height": 980}, device_scale_factor=0.65) as t:
    t.set_default_timeout(7000)
    t.goto(HOME)

    def click(s):
        t.get_by_text(s, exact=True).first.click()

    click("Open playground")
    click("Pool contention")
    t.wait_for_selector(".receipt")
    click("Inspect logs")
    t.wait_for_selector(".record")
    count = t.locator(".record").count()
    root = CASES + "/" + t.evaluate("sessionStorage.getItem('case')")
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
