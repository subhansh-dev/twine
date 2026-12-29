import asyncio
import re
import time
import httpx
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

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
            return JSONResponse({"detail": "Local requests only"}, 403)
        size = h.get("content-length", "0")
        if (
            "transfer-encoding" in h
            or not size.isdecimal()
            or len(size) > 8
            or int(size) > 4600000
        ):
            return JSONResponse({"detail": "Upload too large"}, 413)
    res = await call_next(request)
    res.headers["Cache-Control"] = "no-store"
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'"
    )
    return res


@app.exception_handler(RequestValidationError)
async def validation(req, exc):
    return JSONResponse(
        {"detail": "Invalid input. Check file type and field lengths."}, 422
    )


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
        first=c.events[0]["seq"] if c.events else 1,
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
    lines = redact(data.text).splitlines()
    if (
        not lines
        or len(lines) > 2000
        or any(len(s) > 2000 for s in lines)
        or len(data.text.encode()) > 1048576
    ):
        raise HTTPException(
            413, "Use 1–2000 lines, at most 2,000 characters per line and 1 MiB total."
        )
    out = []
    for line in lines:
        dt = re.search(
            r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)", line
        )
        ref = re.search(
            r'(?i)(?:request[_ -]?id|trace[_ -]?id|req)["\s:=]+([\w.-]{3,64})', line
        )
        out.append(
            c.emit(
                data.source,
                line,
                ref[1] if ref else "",
                timestamp(dt[0]) if dt else None,
            )
        )
    return out


@app.delete("/api/cases/{cid}/events/{eid}")
async def discard(cid: str, eid: str):
    c = current(cid)
    for e in list(c.events):
        if e["id"] == eid:
            c.events.remove(e)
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
    model: Literal["gemma-4-26b-a4b-it", "gemma-4-31b-it"] = MODEL
    ids: list[str] = Field(min_length=1, max_length=2000)
    question: str = Field(min_length=1, max_length=800)


async def evaluate(cid, job):
    try:
        async with asyncio.timeout(155):
            job["result"] = await investigate(
                job["snapshot"], job["question"], job["model"]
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
    snapshot = [e for e in c.events if e["id"] in selected]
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
        model=data.model,
        question=redact(data.question),
        phase="analyzing",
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
    if job["phase"] == "analyzing" and cid in pending:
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
