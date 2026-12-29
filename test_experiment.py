import asyncio
from fastapi.testclient import TestClient
from backend.evidence import Case
from backend.main import app


def test_interventions():
    async def check():
        case = Case()
        for scenario, field, value, before, after in [
            ("pool", "pool", 8, 2, 6),
            ("inventory", "pool", 16, 0, 0),
            ("inventory", "inventory", 12, 0, 6),
            ("session", "expired", 0, 0, 6),
        ]:
            original = await case.run(scenario)
            records = list(case.events)
            trial = await case.experiment(field, value)
            assert trial["control"]["batch"]["success"] == before
            assert trial["variant"]["batch"]["success"] == after
            assert trial["variant"]["batch"]["settings"] == {
                **original["settings"],
                field: value,
            }
            assert (
                len([e for e in trial["control"]["events"] if e["source"] == "Gateway"])
                == 6
            )
            assert case.batch == original and case.settings() == original["settings"]
            assert records == list(case.events)

    asyncio.run(check())


def test_reject_bad_settings():
    with TestClient(app) as client:
        client.headers.update({"x-twine": "1"})
        base = "/api/cases/" + client.post("/api/cases").json()["id"]
        for field, value in [
            ("pool", 0),
            ("pool", 17),
            ("inventory", -5),
            ("expired", 2),
            ("other", 1),
            ("expired", True),
        ]:
            assert (
                client.post(
                    base + "/experiment", json={"setting": field, "value": value}
                ).status_code
                == 422
            )
        assert (
            client.post(
                base + "/experiment", json={"setting": "pool", "value": 8}
            ).status_code
            == 409
        )
        client.delete(base)
