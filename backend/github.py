"""Read one public commit. Only generated GitHub API paths leave this process."""

import asyncio
import json
import re
from fastapi import HTTPException
import httpx
from pydantic import BaseModel, Field
from .evidence import redact, timestamp


class CommitRequest(BaseModel):
    url: str = Field(min_length=1, max_length=320)


COMMIT = re.compile(
    r"https://github\.com/([A-Za-z0-9][A-Za-z0-9-]{0,38})/([A-Za-z0-9._-]{1,100})/commit/([a-fA-F0-9]{40})/?"
)
LIMIT = 2 * 1024 * 1024


def parse_commit(value):
    match = COMMIT.fullmatch(value.strip())
    if not match or match[2] in {".", ".."}:
        raise HTTPException(
            422,
            "Paste a public github.com commit URL with the full 40-character SHA. Remove query strings and fragments.",
        )
    return match[1], match[2], match[3].lower()


async def fetch_commit(value, transport=None):
    owner, repo, sha = parse_commit(value)
    endpoint = f"https://api.github.com/repos/{owner}/{repo}/commits/{sha}"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "Twine-Local",
        "Accept-Encoding": "identity",
    }
    try:
        async with (
            asyncio.timeout(11),
            httpx.AsyncClient(
                timeout=8, follow_redirects=False, trust_env=False, transport=transport
            ) as client,
        ):
            async with client.stream("GET", endpoint, headers=headers) as response:
                if response.status_code in (403, 429):
                    raise HTTPException(
                        429,
                        "GitHub denied access or reached its public API limit. Try again later.",
                    )
                if response.status_code in (404, 422):
                    raise HTTPException(
                        404, "Public commit not found. Check the repository and SHA."
                    )
                if response.status_code != 200:
                    raise HTTPException(
                        502,
                        "GitHub could not return this commit. Check for a renamed repository.",
                    )
                raw = bytearray()
                async for chunk in response.aiter_bytes(65536):
                    if len(raw) + len(chunk) > LIMIT:
                        raise HTTPException(
                            413,
                            "Commit exceeds 2 MiB. Import a smaller local diff instead.",
                        )
                    raw.extend(chunk)
                more = 'rel="next"' in response.headers.get("link", "")
        data = json.loads(raw)
        if data["sha"] != sha:
            raise ValueError()
        commit = data["commit"]
        files = []
        for file in data.get("files", []):
            patch = file.get("patch", "")
            if not patch:
                continue
            lines = redact(patch).splitlines()
            clipped = len(lines) > 300 or any(len(x) > 1750 for x in lines)
            files.append(
                dict(
                    path=redact(file["filename"])[:300],
                    patch="\n".join(x[:1750] for x in lines[:300]),
                    clipped=clipped,
                )
            )
        if not files:
            raise HTTPException(
                422,
                "GitHub returned no readable patches. Binary files and very large changes may be omitted.",
            )
        return dict(
            repo=owner + "/" + repo,
            sha=sha,
            at=timestamp((commit.get("committer") or {}).get("date") or ""),
            title=redact(commit.get("message", "")).partition("\n")[0][:300],
            files=files,
            more=more,
            omitted=len(data["files"]) - len(files),
        )
    except (TimeoutError, httpx.HTTPError):
        raise HTTPException(
            502, "GitHub did not respond. Try again or import a local diff."
        )
    except (KeyError, ValueError, TypeError, AttributeError):
        raise HTTPException(502, "Unexpected response from GitHub.")
