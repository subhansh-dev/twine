import asyncio
import json
import httpx
import pytest
from backend import investigation as ai
from backend.evidence import Case


def test_retry_and_alias_resolution(monkeypatch):
    record = Case().emit("Gateway", "req timed out")
    calls = []
    pauses = []

    async def pause(delay):
        pauses.append(delay)

    async def post(client, url, **kwargs):
        calls.append(url)
        assert "gemma-4-26b-a4b-it" in url
        assert "secret123" not in str(kwargs["json"])
        if len(calls) < 3:
            return httpx.Response(503)
        answer = {
            "status": "supported",
            "summary": "timeout",
            "steps": [{"label": "gateway", "refs": ["e1"]}],
            "alternatives": [],
            "next_check": "check timings",
        }
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"parts": [{"text": json.dumps(answer)}]}}]
            },
        )

    monkeypatch.setattr(ai, "KEY", "test")
    monkeypatch.setattr(ai.asyncio, "sleep", pause)
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    answer = asyncio.run(
        ai.investigate([record], "password=secret123", "gemma-4-26b-a4b-it")
    )
    assert pauses == [2, 4]
    assert answer["steps"][0]["refs"] == [record["id"]]


def test_disallow_other_models():
    with pytest.raises(ValueError):
        asyncio.run(ai.investigate([], "test", "other"))


def test_quota_no_retry(monkeypatch):
    calls = []

    async def post(client, url, **kwargs):
        calls.append(url)
        return httpx.Response(429)

    monkeypatch.setattr(ai, "KEY", "test")
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    with pytest.raises(ValueError, match="quota"):
        asyncio.run(ai.investigate([], "test", "gemma-4-31b-it"))
    assert len(calls) == 1


def test_no_leak_from_exclusion():
    c = Case()
    c.emit("Deploy", "Hidden pool size change 8 to 2")
    e = c.emit("Gateway", "Gateway timeout")
    packet = json.dumps(ai.payload([e], "why"))
    assert "Hidden pool size" not in packet
    assert "Gateway timeout" in packet
