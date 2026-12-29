import asyncio
import httpx
import pytest
from fastapi import HTTPException
from backend.github import fetch_commit, parse_commit, LIMIT

sha = "a" * 40
url = "https://github.com/sample/project/commit/" + sha


def test_only_commit_urls():
    assert parse_commit(url) == ("sample", "project", sha)
    for bad in [
        url + "?token=value",
        url + "#diff",
        url.replace("github.com", "github.com.other"),
        url.replace("project", ".."),
        url[:-2],
        "file:///tmp/data",
        url.replace("sample", "%2f"),
        url.replace("https", "http"),
    ]:
        with pytest.raises(HTTPException):
            parse_commit(bad)


def test_read_only_redacted_preview():
    def handler(request):
        assert (
            str(request.url)
            == "https://api.github.com/repos/sample/project/commits/" + sha
        )
        assert (
            request.method == "GET"
            and "authorization" not in request.headers
            and "x-goog-api-key" not in request.headers
        )
        return httpx.Response(
            200,
            json={
                "sha": sha,
                "commit": {
                    "message": "password=secretvalue",
                    "committer": {"date": "2026-12-29T08:00:00Z"},
                },
                "files": [
                    {"filename": "app", "patch": "+api_key=secretvalue"},
                    {"filename": "binary"},
                ],
            },
        )

    result = asyncio.run(fetch_commit(url, httpx.MockTransport(handler)))
    assert "secretvalue" not in str(result) and result["omitted"] == 1 and result["at"]


def test_reject_redirect_wrong_hash_oversize_and_rate_limit():
    for res, code in [
        (httpx.Response(301, headers={"location": "https://example.org"}), 502),
        (httpx.Response(200, json={"sha": "abc"}), 502),
        (httpx.Response(429), 429),
        (httpx.Response(200, content=b"x" * (LIMIT + 1)), 413),
    ]:
        with pytest.raises(HTTPException) as exc:
            asyncio.run(fetch_commit(url, httpx.MockTransport(lambda request: res)))
        assert exc.value.status_code == code
