import asyncio
from datetime import datetime, timezone
import time
import httpx
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .ingestion import ingest_lines
from .evidence import Case, uid, timestamp, redact, sanitize_image
from .investigation import investigate, MODEL, KEY
from .github import CommitRequest, fetch_commit

cases = {}
pending = {}


def remove(cid):
    cases.pop(cid, None)
    task = pending.pop(cid, None)
    if task:
        task.cancel()


async def cleanup():
    while True:
        await asyncio.sleep(30)
        for cid, c in list(cases.items()):
            if time.monotonic() - c.touched > 1800:
                remove(cid)


@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(cleanup())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
)


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method != "GET":
        h = request.headers
        if (
            h.get("origin") not in (None, "http://" + h.get("host", ""))
            or h.get("x-twine") != "1"
        ):
            return problem(403, "Local requests only")
        size = h.get("content-length", "0")
        if (
            "transfer-encoding" in h
            or not size.isdecimal()
            or len(size) > 8
            or int(size) > 4600000
        ):
            return problem(413, "Upload too large")
    res = await call_next(request)
    res.headers["Cache-Control"] = "no-store"
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'"
    )
    return res


def problem(status, detail):
    return JSONResponse(
        {
            "code": status,
            "message": detail,
            "detail": detail,
            "retryable": status in (408, 429, 502, 503, 504),
        },
        status,
    )


@app.exception_handler(StarletteError)
async def api_error(req, exc):
    return problem(exc.status_code, exc.detail)


@app.exception_handler(RequestValidationError)
async def validation(req, exc):
    return problem(422, "Invalid input. Check file type and field lengths.")


def current(cid):
    if cid not in cases:
        raise HTTPException(404, "Case expired. Start a new case.")
    c = cases[cid]
    c.touched = time.monotonic()
    return c


@app.post("/api/cases")
async def create():
    if len(cases) >= 8:
        idle = [
            cid
            for cid, c in cases.items()
            if not c.events
            and not c.jobs
            and not c.busy
            and time.monotonic() - c.touched > 15
        ]
        if idle:
            remove(min(idle, key=lambda cid: cases[cid].touched))
    if len(cases) >= 8:
        raise HTTPException(429, "Close an existing case or wait for expiration.")
    cid = uid() + uid()
    cases[cid] = Case()
    return dict(id=cid, model=MODEL, configured=bool(KEY))


@app.delete("/api/cases/{cid}")
async def delete(cid: str):
    remove(cid)
    return {"deleted": True}


@app.get("/api/cases/{cid}")
async def resume(cid: str):
    c = current(cid)
    return dict(
        id=cid,
        model=MODEL,
        configured=bool(KEY),
        reports=[j for j in reversed(c.jobs) if j["phase"] == "complete"],
    )


@app.get("/api/cases/{cid}/events")
async def events(cid: str, after: int = 0):
    c = current(cid)
    return dict(
        events=[e for e in c.events if e["seq"] > after],
        cursor=c.seq,
        first=next(iter(c.by_id.values()))["seq"] if c.by_id else 1,
        evicted=c.evicted,
        removed=c.removed,
        floors={src: c.by_id[q[0]]["seq"] for src, q in c.streams.items() if q},
        batch=c.batch,
    )


@app.post("/api/cases/{cid}/github")
async def github_preview(cid: str, request: CommitRequest):
    current(cid)
    return await fetch_commit(request.url)


class Upload(BaseModel):
    source: str = Field(default="Import", min_length=1, max_length=48)
    text: str = Field(default="", max_length=1048576)
    image: str | None = None
    file: bool = False
    delivery_id: str | None = Field(default=None, min_length=1, max_length=80)
    kind: Literal["log", "metric", "note", "diff", "deploy"] = "log"


@app.post("/api/cases/{cid}/assets")
@app.post("/api/cases/{cid}/events")
async def ingest(cid: str, data: Upload):
    c = current(cid)
    if data.image:
        if sum(bool(e["image"]) for e in c.events) >= 2:
            raise HTTPException(
                413, "Two images per case. Remove an image before uploading."
            )
        im = await asyncio.to_thread(sanitize_image, data.image)
        if sum(bool(e["image"]) for e in c.events) >= 2:
            raise HTTPException(413, "Image limit reached")
        return [c.emit("Screen", "Screenshot", stamp=None, image=im)]
    return ingest_lines(c, data)


@app.delete("/api/cases/{cid}/events/{eid}")
async def discard(cid: str, eid: str):
    current(cid).discard(eid)
    return {"deleted": True}


class Run(BaseModel):
    action: Literal["baseline", "pool", "session", "inventory", "repair", "retry"]
    confirm: bool = False


@app.post("/api/cases/{cid}/sandbox")
async def run(cid: str, data: Run):
    c = current(cid)
    if c.busy:
        raise HTTPException(409, "Wait until the current batch finishes.")
    if data.action == "repair" and not data.confirm:
        raise HTTPException(409, "Confirm repair first.")
    return await c.run(data.action)


@app.post("/api/cases/{cid}/sandbox/fault")
async def fault(cid: str, data: Run):
    if data.action not in ("inventory", "session", "pool"):
        raise HTTPException(422, "Select a named checkout fault.")
    return await run(cid, data)


@app.post("/api/cases/{cid}/sandbox/checkout")
async def checkout(cid: str):
    return await run(cid, Run(action="retry"))


class Repair(BaseModel):
    confirm: bool = Field(strict=True)
    repair_id: Literal["restore-baseline"]


@app.post("/api/cases/{cid}/sandbox/repair")
async def repair(cid: str, data: Repair):
    return await run(cid, Run(action="repair", confirm=data.confirm))


class Experiment(BaseModel):
    setting: Literal["pool", "inventory", "expired"]
    value: int = Field(strict=True, ge=0, le=1000)


@app.post("/api/cases/{cid}/experiment")
async def experiment(cid: str, data: Experiment):
    lo, hi = {"pool": (1, 16), "inventory": (0, 1000), "expired": (0, 1)}[data.setting]
    if not lo <= data.value <= hi:
        raise HTTPException(422, "Setting outside its sandbox range.")
    return await current(cid).experiment(data.setting, data.value)


class Selection(BaseModel):
    cutoff: str | None = Field(default=None, max_length=40)
    include_untimed: bool = False
    excluded_ids: list[str] = Field(default_factory=list, max_length=32000)
    omitted: int = Field(default=0, ge=0, le=32000)
    model: Literal["gemma-4-26b-a4b-it", "gemma-4-31b-it"] = MODEL
    ids: list[str] = Field(min_length=1, max_length=2000)
    question: str = Field(min_length=1, max_length=800)


async def evaluate(cid, job):
    def stage(phase):
        job["phase"] = phase

    try:
        async with asyncio.timeout(155):
            job["result"] = await investigate(
                job["snapshot"], job["question"], job["model"], stage
            )
            job["phase"] = "complete"
    except (TimeoutError, httpx.TimeoutException):
        job.update(
            phase="failed",
            error="Gemma timed out. Your evidence is safe locally. Retry or narrow the selection.",
        )
    except ValueError as exc:
        job.update(phase="failed", error=str(exc))
    except Exception:
        job.update(
            phase="failed",
            error="Could not reach Gemma. Check the connection and retry.",
        )
    finally:
        pending.pop(cid, None)


@app.post("/api/cases/{cid}/investigations")
async def analyze(cid: str, data: Selection):
    c = current(cid)
    if cid in pending:
        raise HTTPException(409, "Investigation in progress")
    selected = set(data.ids)
    if len(selected) != len(data.ids) or selected.intersection(data.excluded_ids):
        raise HTTPException(422, "IDs must be unique and not excluded.")
    snapshot = [dict(e) for e in c.events if e["id"] in selected]
    if data.cutoff:
        cutoff = timestamp(data.cutoff)
        if not cutoff or any(
            (e["at"] > cutoff if e["at"] else not data.include_untimed)
            for e in snapshot
        ):
            raise HTTPException(422, "Selection exceeds the replay cutoff.")

    if len(snapshot) != len(selected):
        raise HTTPException(409, "Evidence changed. Refresh your selection.")
    if sum(len(e["text"].encode()) + 150 for e in snapshot) > 36000:
        raise HTTPException(
            413,
            "Narrow the input to 36 KB including record metadata. Nothing was sent.",
        )
    snapshot.sort(key=lambda e: (e["at"] or "Z", e["seq"]))
    job = dict(
        id=uid(),
        snapshot=snapshot,
        case_id=cid,
        created_at=datetime.now(timezone.utc).isoformat(),
        cutoff=data.cutoff,
        included_ids=data.ids,
        excluded_ids=data.excluded_ids,
        omitted=data.omitted,
        evicted=c.evicted,
        model=data.model,
        question=redact(data.question),
        phase="preparing",
    )
    c.jobs.append(job)
    pending[cid] = asyncio.create_task(evaluate(cid, job))
    return dict(id=job["id"])


def find_job(cid: str, jid: str):
    for job in current(cid).jobs:
        if job["id"] == jid:
            return job
    raise HTTPException(404, "Assessment expired")


@app.get("/api/cases/{cid}/investigations/{jid}")
async def result(cid: str, jid: str):
    job = find_job(cid, jid)
    if job["phase"] != "complete":
        return {key: job[key] for key in ("id", "phase", "error") if key in job}
    return job


@app.delete("/api/cases/{cid}/investigations/{jid}")
async def cancel(cid: str, jid: str):
    job = find_job(cid, jid)
    if job["phase"] not in ("complete", "failed") and cid in pending:
        task = pending[cid]
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        job.update(
            phase="failed",
            error="Investigation stopped. The request may already have reached Google.",
        )
    return {"phase": job["phase"]}


dist = Path(__file__).resolve().parents[1] / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True))
