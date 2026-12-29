"""Public GitHub read only. No model requests."""

from smoke_browser import HOME, smoke_page

with smoke_page(viewport={"width": 1360, "height": 880}, device_scale_factor=0.7) as t:
    t.set_default_timeout(15000)
    t.goto(HOME)

    def click(label):
        t.get_by_text(label, exact=True).first.click()

    click("GitHub")
    t.get_by_label("Commit URL").fill(
        "https://github.com/octocat/Hello-World/commit/7fd1a60b01f91b314f59955a4e4d4e80d8edf11d"
    )
    click("Preview commit")
    t.wait_for_selector(".patches pre,dialog [role=alert]")
    assert t.locator(".patches pre").count(), t.locator("dialog").inner_text()
    assert t.locator(".record").count() == 0
    t.screenshot(path="github.png")
    click("Review selected changes")
    assert "deployment unconfirmed" in t.locator("dialog textarea").input_value()
    click("Add to case")
    t.wait_for_selector(".record")
    assert "octocat/Hello-World" in t.locator(".records").inner_text()
    click("Analyze")
    t.wait_for_selector(".review .excerpt")
    assert "README" in t.locator(".review").inner_text()
    t.keyboard.press("Escape")
    print("GitHub public commit, source review and outgoing preview passed")
