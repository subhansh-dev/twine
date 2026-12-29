import asyncio
import base64
import io
import re
import secrets
import time
from collections import deque, defaultdict
from datetime import datetime, timezone

from fastapi import HTTPException
from PIL import Image


def uid():
    return secrets.token_hex(6)


SENSITIVE = [
    r"-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)",
    r"(?im)\b(?:authorization|set-cookie|cookie)\s*[:=].*$",
    r"""(?i)\b(?:api[_-]?key|password|passwd|secret|(?:access[_-]?)?token|client_secret)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)""",
    r"(?i)(?:[a-z][\w+.-]*://[^/\s]+:[^/\s]+@|bearer\s+[\w./+=-]+|(?:sk-|ghp_|AIza|AQ\.)[\w.-]{12,})",
]


def redact(text):
    for pattern in SENSITIVE:
        text = re.sub(pattern, "[MASKED]", text)
    return text


def sanitize_image(data):
    try:
        raw = base64.b64decode(data, validate=True)
        if len(raw) > 3 * 1024**2:
            raise ValueError()
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as im:
            if im.width * im.height > 12000000:
                raise ValueError()
            im.thumbnail((2048, 2048))
            out = io.BytesIO()
            clean = im.convert("RGB")
            clean.info.clear()
            clean.save(out, format="PNG")
            if out.tell() > 3 * 1024**2:
                raise ValueError()
            return base64.b64encode(out.getvalue()).decode()
    except (ValueError, OSError, Image.DecompressionBombError, SyntaxError):
        raise HTTPException(
            422, "Use a PNG or JPEG under 3 MB and 12 MP. Try cropping the image."
        )


def timestamp(value):
    try:
        d = datetime.fromisoformat(value)
        return (
            d.astimezone(timezone.utc).isoformat(timespec="milliseconds")
            if d.tzinfo
            else None
        )
    except (ValueError, OverflowError):
        return None


class Case:
    def __init__(self):
        self.prefix = "e" + secrets.token_hex(4) + "-"
        self.by_id = {}
        self.streams = defaultdict(deque)
        self.evicted = 0
        self.removed = 0
        self.import_sources = set()
        self.imports = 0
        self.seen = deque(maxlen=128)
        self.seq = 0
        self.touched = time.monotonic()
        self.jobs = deque(maxlen=5)
        self.capacity = 8
        self.inventory_delay = 0.012
        self.expired = False
        self.busy = False
        self.batch = None

    @property
    def events(self):
        return list(self.by_id.values())

    def discard(self, key):
        e = self.by_id.pop(key, None)
        if e:
            self.streams[e["source"]].remove(key)
            self.removed += 1

    def emit(
        self,
        source,
        text,
        req="",
        stamp="now",
        image=None,
        *,
        line=None,
        kind=None,
        warning=None,
    ):
        self.seq += 1
        received = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
        if stamp == "now":
            stamp = received
        source = redact(source)
        cleaned = redact(text)
        key = f"{self.prefix}{self.seq}"
        event = dict(
            id=key,
            seq=self.seq,
            source=source,
            service=source,
            received_at=received,
            source_line=line,
            kind=kind
            or ("screenshot" if image else "deploy" if source == "Deploy" else "log"),
            asset_id=key if image else None,
            warning=warning,
            redaction_count=cleaned.count("[MASKED]"),
            text=cleaned,
            req=redact(req),
            at=stamp,
            image=image,
        )
        queue = self.streams[source]
        if len(queue) >= 2000:
            self.by_id.pop(queue.popleft())
            self.evicted += 1
        queue.append(key)
        self.by_id[key] = event
        return event

    def settings(self):
        return dict(
            pool=self.capacity,
            inventory=round(self.inventory_delay * 1000),
            expired=int(self.expired),
        )

    async def experiment(self, setting, value):
        if self.busy or not self.batch:
            raise HTTPException(409, "Finish a checkout batch first.")
        control = self.settings()
        if control[setting] == value:
            raise HTTPException(422, "Choose a different value for the comparison.")

        async def measure(config):
            trial = Case()
            trial.capacity = config["pool"]
            trial.inventory_delay = config["inventory"] / 1000
            trial.expired = bool(config["expired"])
            result = await trial.run("retry", include_distractor=False)
            return dict(batch=result, events=list(trial.events))

        self.busy = True
        try:
            return dict(
                control=await measure(control),
                variant=await measure({**control, setting: value}),
            )
        finally:
            self.busy = False

    async def run(self, action, include_distractor=True):
        if self.busy:
            raise HTTPException(409, "Checkout already running")
        self.busy = True
        try:
            if action != "retry":
                old_capacity, old_delay = self.capacity, self.inventory_delay
                if action == "repair" and (
                    not self.batch
                    or not (self.expired or self.capacity != 8 or old_delay > 0.1)
                ):
                    raise HTTPException(409, "No sandbox fault to repair")
                self.capacity = 2 if action == "pool" else 8
                self.expired = action == "session"
                self.inventory_delay = 0.32 if action == "inventory" else 0.012
                if old_capacity != self.capacity:
                    self.emit(
                        "Deploy",
                        f"Released configuration diff: DB_POOL_SIZE {old_capacity} → {self.capacity}",
                    )
                if old_delay != self.inventory_delay:
                    self.emit(
                        "Deploy",
                        f"Inventory processing delay {round(old_delay * 1000)} → {round(self.inventory_delay * 1000)} ms",
                    )
                if action == "repair":
                    self.emit(
                        "Deploy",
                        "Restored baseline configuration and refreshed test session",
                    )
            pool = asyncio.Semaphore(self.capacity)
            started = time.monotonic()
            self.emit("Database", "Health probe succeeded")
            self.emit(
                "Checkout",
                "Starting 6 concurrent requests; acquisition deadline 100 ms",
            )

            async def attempt(expiry):
                ref = secrets.token_hex(4).upper()
                if expiry < time.time():
                    self.emit("Auth", "Session expired", ref)
                    self.emit("Gateway", "401 Unauthorized", ref)
                    return (401, ref)
                self.emit("Auth", "Session accepted", ref)
                try:
                    await asyncio.wait_for(asyncio.sleep(self.inventory_delay), 0.15)
                except TimeoutError:
                    self.emit(
                        "Inventory", "Stock reservation timed out after 150 ms", ref
                    )
                    self.emit(
                        "Checkout", "Waiting for inventory exceeded deadline", ref
                    )
                    self.emit(
                        "Gateway", "504 Gateway timeout waiting for checkout", ref
                    )
                    return (504, ref)
                self.emit("Inventory", "Stock reserved", ref)
                try:
                    await asyncio.wait_for(pool.acquire(), 0.1)
                except TimeoutError:
                    self.emit("Database", "Connection pool wait exceeded deadline", ref)
                    self.emit(
                        "Checkout", "Pool acquisition timed out after 100 ms", ref
                    )
                    self.emit(
                        "Gateway", "504 Gateway timeout waiting for checkout", ref
                    )
                    return (504, ref)
                try:
                    self.emit("Database", "Connection acquired", ref)
                    await asyncio.sleep(0.25)
                    self.emit("Checkout", "Order committed", ref)
                    self.emit("Gateway", "200 Order placed", ref)
                    return (200, ref)
                finally:
                    pool.release()

            responses = await asyncio.gather(
                *(attempt(time.time() + (-1 if self.expired else 60)) for _ in range(6))
            )
            if self.capacity == 2 and include_distractor:
                responses.append(await attempt(time.time() - 1))
            result = dict(
                settings=self.settings(),
                success=sum(code == 200 for code, _ in responses[:6]),
                duration=round((time.monotonic() - started) * 1000),
                failures=[
                    dict(code=code, ref=ref) for code, ref in responses if code != 200
                ],
                timeouts=sum(code == 504 for code, _ in responses[:6]),
            )
            self.batch = result
            return result
        finally:
            self.busy = False
