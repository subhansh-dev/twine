"""Run with python test_ui_flow.py. Network mocks exist only inside this isolated Chrome test."""

if __name__ == "__main__":
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        t = browser.new_page()
        t.set_default_timeout(6500)
        errors = []
        t.on("pageerror", lambda error: errors.append(str(error)))
        requests = []

        def response(route):
            if route.request.method == "POST":
                requests.append(route.request.post_data_json)
                route.fulfill(json={"id": "mock"})
                return
            ids = requests[-1]["ids"]
            snapshot = [
                dict(id=k, seq=i, source="Test", text="test observation")
                for i, k in enumerate(ids)
            ]
            route.fulfill(
                json=dict(
                    id=str(len(requests)),
                    model="TEST ONLY",
                    phase="complete",
                    question="why",
                    snapshot=snapshot,
                    result=dict(
                        status="uncertain",
                        summary="Test result",
                        warnings=[],
                        steps=[dict(label="Source", refs=[ids[0]], link="inferred")],
                        alternatives=[],
                        next_check="Test again",
                        fix=None,
                    ),
                )
            )

        t.route("**/investigations*", response)
        t.route("**/investigations/*", response)
        t.goto("http://127.0.0.1:8740")

        def click(label):
            t.get_by_text(label, exact=True).first.click()

        click("Paste logs")
        t.get_by_label("Logs or configuration").fill(
            "Token=demo_secret\nrequest_id=abc 504"
        )
        click("Add to case")
        t.wait_for_selector(".record")
        assert "demo_secret" not in t.locator(".records").inner_text()
        click("Analyze")
        click("Send to Gemma 4")
        t.wait_for_selector("text=Gemma path")
        assert t.locator('.flowtabs [aria-pressed="true"]').inner_text() == "Gemma path"
        click("List")
        t.wait_for_selector(".flow-list li")
        click("Gemma path")
        t.wait_for_selector(".vertex")
        with t.expect_download() as saved:
            click("Report.md")
        md = saved.value.path().read_text(encoding="utf-8")
        assert (
            "Test result" in md and "demo_secret" not in md and "test observation" in md
        )
        t.locator(".node").click()
        click("Exclude from next analysis")
        click("Reassess")
        click("Send to Gemma 4")
        t.wait_for_selector("text=Compare with previous assessment")
        assert len(requests) == 2 and requests[1]["ids"] == requests[0]["ids"][1:]
        click("Save case")
        t.get_by_label("Case name").fill("Saved test report")
        click("Save locally")
        t.wait_for_selector("text=All snapshots")
        t.keyboard.press("Escape")
        click("New case")
        click("Delete and start fresh")
        t.wait_for_selector(".hero")
        t.reload()
        click("History (1)")
        t.locator("dialog .entry").first.click()
        t.wait_for_selector("dialog article")
        t.locator("dialog .node").click()
        assert t.locator("dialog .inspect").count() == 1
        assert not t.locator("dialog").get_by_text("Exclude from next analysis").count()
        assert len(requests) == 2
        assert not errors, errors
        print("Isolated UI test passed. No Google request.")
        browser.close()
