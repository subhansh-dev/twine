"""Manual Gemma evaluation. Sends only generated checkout evidence to Google."""

import argparse
import asyncio
import base64
import io
import time
from PIL import Image, ImageDraw
from backend.evidence import Case
from backend.investigation import ALLOWED, MODEL, investigate


async def main(model, trials):
    c = Case()
    batch = await c.run("pool")
    records = list(c.events)
    if not batch["timeouts"]:
        raise RuntimeError("The sandbox did not reproduce a timeout")
    for trial in trials:
        if trial == "inventory":
            current = Case()
            failure = await current.run("inventory")
            chosen = failure["failures"][0]
            evidence = list(current.events)
        else:
            chosen = batch["failures"][-1 if trial == "session" else 0]
            evidence = records
        ref = chosen["ref"]
        im = Image.new("RGB", (780, 146), "white")
        ImageDraw.Draw(im).text(
            (18, 32), "Checkout failed / " + ref, fill="black", font_size=43
        )
        output = io.BytesIO()
        im.save(output, format="PNG")
        screen = c.emit(
            "Screen",
            "Screenshot",
            stamp=None,
            image=base64.b64encode(output.getvalue()).decode(),
        )
        selected = [
            e for e in evidence if trial != "missing" or e["source"] != "Deploy"
        ]
        if trial != "ambiguous":
            selected.append(screen)
        started = time.monotonic()
        print(
            trial,
            model,
            "expected request",
            ref if trial != "ambiguous" else "unknown",
            flush=True,
        )
        try:
            report = await asyncio.wait_for(
                investigate(selected, "Why did this attempt fail?", model), 155
            )
            print(report["status"], report["summary"], report["warnings"])
            for step in report["steps"]:
                print(step["label"], step["refs"])
        except Exception as exc:
            print(
                "Inconclusive",
                type(exc).__name__,
                str(exc) if isinstance(exc, ValueError) else "",
            )
        print(round(time.monotonic() - started, 1), "seconds", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=sorted(ALLOWED), default=MODEL)
    parser.add_argument(
        "trials",
        nargs="+",
        choices=["timeout", "session", "missing", "ambiguous", "inventory"],
    )
    args = parser.parse_args()
    asyncio.run(main(args.model, args.trials))
