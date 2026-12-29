"""Parse one sanitized text submission atomically. Do not guess missing time zones."""

import json
import re
from fastapi import HTTPException
from .evidence import redact, timestamp

TIME = re.compile(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)")
REF = re.compile(r'(?i)(?:request[_ -]?id|trace[_ -]?id|req)["\s:=]+([\w.-]{3,64})')


def parse(line, source, number, kind):
    stamp = TIME.search(line)
    match = REF.search(line)
    fields = dict(
        source=source,
        text=line,
        line=number,
        kind=kind,
        req=match[1] if match else "",
        stamp=timestamp(stamp[0]) if stamp else None,
    )
    if line.lstrip().startswith("{"):
        try:
            obj = json.loads(line)
            if not isinstance(obj, dict):
                raise ValueError()
        except (ValueError, RecursionError):
            fields["warning"] = "Malformed JSON or masked field. Preserved as text."
        else:

            def get(*keys):
                return next(
                    (
                        str(obj[k]).strip()
                        for k in keys
                        if isinstance(obj.get(k), (str, int)) and str(obj[k]).strip()
                    ),
                    "",
                )

            service = get("source", "service")
            if service:
                fields["source"] = redact(service)[:48]
            req = get("request_id", "requestId", "trace_id", "traceId", "req")
            if req:
                fields["req"] = redact(req)[:128]
            when = get("timestamp", "occurred_at", "time", "at")
            if when:
                fields["stamp"] = timestamp(when)
            if obj.get("kind") in ("metric", "log", "note", "deploy", "diff"):
                fields["kind"] = obj["kind"]
    return fields


def ingest_lines(c, data):
    source = redact(data.source.strip())
    if not source:
        raise HTTPException(422, "Provide a source name.")
    if data.delivery_id and data.delivery_id in c.seen:
        return []
    if data.file and c.imports >= 4:
        raise HTTPException(413, "Four text files already imported. Start a new case.")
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
    parsed = [parse(line, source, i, data.kind) for i, line in enumerate(lines, 1)]
    sources = {row["source"] for row in parsed}
    if len(c.import_sources | sources) > 8:
        raise HTTPException(
            413, "Limit of eight imported streams reached. Split the case."
        )
    c.import_sources.update(sources)
    if data.file:
        c.imports += 1
    if data.delivery_id:
        c.seen.append(data.delivery_id)
    return [c.emit(**row) for row in parsed]
