"""Create an isolated Chrome page and release only cases created by this test."""

import re
from contextlib import contextmanager

from playwright.sync_api import sync_playwright

HOME = "http://127.0.0.1:8740/"
CASES = HOME + "api/cases"


@contextmanager
def smoke_page(**options):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(**options)
        created = set()

        def remember(request):
            if request.method != "POST" or request.url != CASES:
                return
            response = request.response()
            if response and response.ok:
                cid = response.json()["id"]
                if re.fullmatch(r"[a-f0-9]{24}", cid):
                    created.add(cid)

        page.on("requestfinished", remember)
        try:
            yield page
        finally:
            # A test can create multiple cases via New case. DELETE is idempotent.
            try:
                for cid in created:
                    page.request.delete(
                        f"{CASES}/{cid}",
                        headers={"x-twine": "1"},
                        fail_on_status_code=True,
                        timeout=5000,
                    )
            finally:
                browser.close()
