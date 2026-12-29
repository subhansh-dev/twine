import asyncio
from backend.evidence import Case, redact, timestamp


def test_checkout():
    c = Case()
    assert asyncio.run(c.run("baseline"))["success"] == 6
    fault = asyncio.run(c.run("pool"))
    assert fault["timeouts"] == 4 and fault["failures"][-1]["code"] == 401
    assert asyncio.run(c.run("repair"))["success"] == 6
    assert asyncio.run(c.run("session"))["success"] == 0


def test_mask():
    assert "sensitive" not in redact(
        '{"password":"sensitive value"}\nAuthorization: Bearer sensitive\napi_key=sensitive'
    )
    assert timestamp("2026-01-01T05:30:00+05:30").startswith("2026-01-01T00:00")
    assert timestamp("2026-01-01") is None


def test_two_causes_one_symptom():
    c = Case()
    for action, expected in [
        ("pool", "pool"),
        ("inventory", "inventory"),
        ("retry", "inventory"),
    ]:
        result = asyncio.run(c.run(action))
        assert result["timeouts"] == (4 if expected == "pool" else 6)
        req = result["failures"][0]["ref"]
        trace = [e for e in c.events if e["req"] == req]
        assert trace[-1]["text"] == "504 Gateway timeout waiting for checkout"
        assert expected in trace[-2]["text"].lower()
        assert any(e["source"] == "Database" for e in trace) == (expected == "pool")
    assert asyncio.run(c.run("repair"))["success"] == 6
    assert asyncio.run(c.run("retry"))["success"] == 6
