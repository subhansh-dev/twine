import json, asyncio, io, base64
import httpx
import pytest
from PIL import Image
from fastapi.testclient import TestClient
import backend.main as main
from backend.evidence import Case, sanitize_image
from backend import investigation as ai


@pytest.fixture()
def case():
    with TestClient(main.app) as client:
        client.headers.update({"x-twine": "1"})
        base = "/api/cases/" + client.post("/api/cases").json()["id"]
        yield client, base
        client.delete(base)


def test_metadata_and_dedup(case):
    c, b = case
    data = {
        "text": '{"service":"auth","request_id":"a12","timestamp":"2026-01-01T05:30:00+05:30"}\n{bad\npassword=hiddenvalue',
        "delivery_id": "batch1",
    }
    r = c.post(b + "/events", json=data).json()
    assert (
        r[0]["source"] == "auth"
        and r[0]["at"].endswith("00:00:00.000+00:00")
        and r[0]["req"] == "a12"
    )
    assert r[1]["warning"] and r[1]["at"] is None and r[1]["source_line"] == 2
    assert r[2]["received_at"] and r[2]["redaction_count"] == 1
    assert not c.post(b + "/events", json=data).json()
    assert len(c.get(b + "/events").json()["events"]) == 3


def test_eviction(case, monkeypatch):
    async def fake(events, q, model, progress=None):
        return {"summary": events[0]["text"]}

    monkeypatch.setattr(main, "investigate", fake)
    c, b = case
    e = c.post(b + "/events", json={"text": "first"}).json()[0]
    j = c.post(b + "/investigations", json={"ids": [e["id"]], "question": "why"}).json()
    c.post(b + "/events", json={"text": "next\n" * 2000})
    r = c.get(b + "/events").json()
    assert r["evicted"] == 1 and r["first"] == 2
    assert c.get(b + "/investigations/" + j["id"]).json()["snapshot"][0] == e


def test_input_and_cutoff(case):
    c, b = case
    assert c.post(b + "/assets", json={"text": "x" * 1048577}).status_code == 422
    for i in range(4):
        r = c.post(b + "/assets", json={"text": "test", "file": True})
        assert r.status_code == 200
    assert c.post(b + "/assets", json={"text": "test", "file": True}).status_code == 413
    a, d = c.post(
        b + "/events", json={"text": "2026-01-03T04:00:00Z late\nuntimed"}
    ).json()
    for e in (a, d):
        assert (
            c.post(
                b + "/investigations",
                json={
                    "ids": [e["id"]],
                    "cutoff": "2026-01-03T03:00:00Z",
                    "question": "why",
                },
            ).status_code
            == 422
        )
    assert (
        c.post(
            b + "/investigations",
            json={"ids": [a["id"]], "excluded_ids": [a["id"]], "question": "why"},
        ).status_code
        == 422
    )


def test_masks_and_excluded_text():
    c = Case()
    c.emit("Deploy", "DO NOT REUSE PREVIOUS")
    text = c.emit("Log", "password=hiddenvalue")
    raw = io.BytesIO()
    Image.new("RGB", (50, 50), "black").save(raw, format="PNG")
    image = c.emit(
        "Screen", "Screenshot", image=sanitize_image(base64.b64encode(raw.getvalue()))
    )
    body = ai.payload([text, image], "why")
    assert "hiddenvalue" not in str(body) and "DO NOT REUSE" not in str(body)
    assert Image.open(
        io.BytesIO(
            base64.b64decode(body["contents"][0]["parts"][-1]["inline_data"]["data"])
        )
    ).getpixel((20, 20)) == (0, 0, 0)


def test_bad_output_once(monkeypatch):
    attempts = []

    async def post(*args, **kwargs):
        attempts.append(1)
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": "invalid"}]}}]}
        )

    monkeypatch.setattr(ai, "KEY", "test")
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    with pytest.raises(ValueError, match="invalid report"):
        asyncio.run(ai.investigate([], "why"))
    assert len(attempts) == 2


def test_missing_deployment():
    e = Case().emit("Checkout", "Acquisition timeout")
    answer = ai.Finding(
        summary="DB_POOL_SIZE reduced",
        status="supported",
        steps=[dict(label="timeout", refs=[e["id"]])],
        alternatives=[],
        next_check="Check settings",
    )
    assert ai.verify(answer, [e])["status"] == "insufficient"


def test_quarantine_keeps_verified_steps():
    c = Case()
    good = c.emit("Database", "Connection pool wait exceeded deadline", req="R1")
    answer = ai.Finding(
        status="supported",
        summary="Pool wait exceeded the deadline",
        steps=[
            dict(label="invented step", refs=["e-does-not-exist"]),
            dict(label="pool wait", refs=[good["id"]]),
        ],
        alternatives=[
            dict(label="uncited alternative", refs=["e-fake"], missing="more data")
        ],
        next_check="Rerun the batch",
    )
    result = ai.verify(answer, [good])
    assert [s["label"] for s in result["steps"]] == ["pool wait"]
    assert result["alternatives"] == []
    assert result["status"] == "insufficient"
    assert result["summary"] != answer.summary
    assert result["fix"] is None
    assert any("Quarantined" in w for w in result["warnings"])
    assert "e-does-not-exist" not in str(result)


def test_invalid_counterevidence_is_removed():
    e = Case().emit("Gateway", "504 Gateway timeout", req="R2")
    answer = ai.Finding(
        status="supported",
        summary="Gateway timed out for R2",
        against=["e-invented"],
        steps=[dict(label="timeout", refs=[e["id"]])],
        alternatives=[],
        next_check="Check pool wait",
    )
    result = ai.verify(answer, [e])
    assert result["against"] == []
    assert result["status"] == "uncertain"
    assert any("counterevidence" in w for w in result["warnings"])


def test_progress_phases(monkeypatch):
    record = Case().emit("Checkout", "Pool acquisition timed out", req="R9")

    async def post(*args, **kwargs):
        body = {
            "status": "supported",
            "summary": "timeout",
            "steps": [{"label": "pool wait", "refs": ["e1"]}],
            "alternatives": [],
            "next_check": "rerun",
        }
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": json.dumps(body)}]}}]},
        )

    monkeypatch.setattr(ai, "KEY", "test")
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    calls = []
    answer = asyncio.run(
        ai.investigate([record], "why", "gemma-4-26b-a4b-it", calls.append)
    )
    assert calls == ["awaiting provider", "verifying"]
    assert answer["status"] == "supported"

    async def fake(events, question, model, progress=None):
        progress("awaiting provider")
        return {"ok": True}

    monkeypatch.setattr(main, "investigate", fake)
    job = dict(
        snapshot=[record],
        question="why",
        model="gemma-4-26b-a4b-it",
        phase="preparing",
    )
    asyncio.run(main.evaluate("phase-case", job))
    assert job["phase"] == "complete" and job["result"] == {"ok": True}


def test_quarantine_never_joins_across_a_gap():
    c = Case()
    a = c.emit("Gateway", "request", req="ABC")
    b = c.emit("Gateway", "failed", req="ABC")
    answer = ai.Finding(
        status="supported",
        summary="Invalid causal bridge",
        steps=[
            dict(label="A", refs=[a["id"]]),
            dict(label="invented", refs=["invalid"]),
            dict(label="B", refs=[b["id"]]),
        ],
        alternatives=[],
        next_check="Check",
        fix=dict(
            label="change", refs=[a["id"]], test="test", rollback="undo", risk="risk"
        ),
    )
    result = ai.verify(answer, [a, b])
    assert result["status"] == "uncertain" and result["fix"] is None
    assert result["steps"][-1]["link"] == "evidence gap"
    assert "Invalid causal bridge" not in str(result)


def test_multi_request_path_suppresses_repairs():
    c = Case()
    records = [c.emit("Auth", "failed", req=q) for q in ["one", "two"]]
    answer = ai.Finding(
        status="supported",
        summary="Auth failed",
        steps=[dict(label="Auth", refs=[e["id"] for e in records])],
        alternatives=[],
        next_check="check",
        fix=dict(
            label="change", refs=[records[0]["id"]], test="t", rollback="r", risk="x"
        ),
    )
    result = ai.verify(answer, records)
    assert result["status"] == "uncertain" and result["fix"] is None
