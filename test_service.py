import asyncio
import time
import json
from fastapi.testclient import TestClient
import backend.main as main
from backend.investigation import Finding, verify, payload


def test_citations():
    c = main.Case()
    e = c.emit("Gateway", "timeout")
    f = Finding(
        status="supported",
        summary="issue",
        steps=[dict(label="x", refs=[e["id"]])],
        alternatives=[],
        next_check="check",
    )
    assert verify(f, [e])["steps"]
    assert verify(f, [])["status"] == "insufficient"
    assert not verify(f, [main.Case().emit("Gateway", "timeout")])["steps"]


def test_api(monkeypatch):
    async def mock(events, q, model, progress=None):
        await asyncio.sleep(0.03)
        return {"count": len(events)}

    monkeypatch.setattr(main, "investigate", mock)
    with TestClient(main.app) as client:
        assert client.post("/api/cases").status_code == 403
        client.headers.update({"x-twine": "1"})
        assert (
            client.post(
                "/api/cases", headers={"origin": "https://other.example"}
            ).status_code
            == 403
        )
        base = "/api/cases/" + client.post("/api/cases").json()["id"]
        assert (
            client.post(base + "/sandbox", json={"action": "repair"}).status_code == 409
        )
        e = client.post(
            base + "/events",
            json={"text": "2026-12-29T08:10:00Z req:abcd API_KEY=sensitive"},
        ).json()[0]
        assert e["req"] == "abcd"
        assert "sensitive" not in json.dumps(payload([e], "password=sensitive"))
        assert client.post(base + "/events", json={"image": "xyz"}).status_code == 422
        body = {"ids": [e["id"]], "question": "why"}
        j = client.post(base + "/investigations", json=body).json()
        client.delete(base + "/events/" + e["id"])
        time.sleep(0.1)
        res = client.get(base + "/investigations/" + j["id"]).json()
        assert res["result"]["count"] == 1
        assert client.post(base + "/investigations", json=body).status_code == 409
        client.delete(base)
        assert client.get(base + "/events").status_code == 404


def test_conflicting_timeline():
    c = main.Case()
    a = c.emit("Checkout", "timeout", req="ABC", stamp="2026-12-29T10:00:01Z")
    b = c.emit("Gateway", "error", req="XYZ", stamp="2026-12-29T10:00:00Z")
    report = Finding(
        status="supported",
        summary="timeout",
        steps=[dict(label=e["text"], refs=[e["id"]]) for e in [a, b]],
        alternatives=[],
        next_check="verify",
    )
    result = verify(report, [a, b])
    assert result["status"] == "uncertain"
    assert len(result["warnings"]) == 2


def test_cancel_and_small_poll(monkeypatch):
    async def slow(*args):
        await asyncio.sleep(30)

    monkeypatch.setattr(main, "investigate", slow)
    with TestClient(main.app) as client:
        client.headers.update({"x-twine": "1"})
        base = "/api/cases/" + client.post("/api/cases").json()["id"]
        e = client.post(base + "/events", json={"text": "synthetic"}).json()[0]
        selection = {"ids": [e["id"]], "question": "why"}
        path = base + "/investigations"
        job = path + "/" + client.post(path, json=selection).json()["id"]
        assert "snapshot" not in client.get(job).json()
        assert client.post(path, json=selection).status_code == 409
        assert client.delete(job).json()["phase"] == "failed"
        assert client.get(base + "/events").json()["events"] == [e]
        client.delete(base)
