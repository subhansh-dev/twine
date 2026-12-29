import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Undo2, ShieldCheck } from "lucide-react";
import { mask } from "./api";

export type Draft = {
  image?: string;
  text?: string;
  source: string;
  file?: boolean;
  kind?: string;
};
export function Editor({
  draft,
  submit,
}: {
  draft: Draft;
  submit: (data: Draft) => Promise<void>;
}) {
  const [text, setText] = useState(mask(draft.text || ""));
  const [name, setName] = useState(draft.source);
  const [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const origin = useRef<number[] | null>(null);
  const [ready, setReady] = useState(false);
  const [boxes, setBoxes] = useState<number[][]>([]);
  const photo = useRef<HTMLImageElement | null>(null);
  function paint(all: number[][]) {
    const img = photo.current,
      el = canvas.current;
    if (!img || !el) return;
    const c = el.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, el.width, el.height);
    c.drawImage(img, 0, 0, el.width, el.height);
    c.fillStyle = "black";
    all.forEach(([x, y, w, h]) => c.fillRect(x, y, w, h));
  }
  useEffect(() => {
    if (!draft.image) return;
    const img = new Image();
    img.onload = () => {
      if (!canvas.current) return;
      if (img.width * img.height > 12000000) {
        setErr("Image exceeds 12 MP");
        return;
      }
      const scale = Math.min(1, 2048 / Math.max(img.width, img.height));
      canvas.current.width = Math.max(1, Math.round(img.width * scale));
      canvas.current.height = Math.max(1, Math.round(img.height * scale));
      photo.current = img;
      paint([]);
      setReady(true);
    };
    img.onerror = () => setErr("Cannot decode image");
    img.src = draft.image;
  }, [draft]);
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget,
      b = el.getBoundingClientRect();
    return [
      ((e.clientX - b.left) * el.width) / b.width,
      ((e.clientY - b.top) * el.height) / b.height,
    ];
  }
  function draw(e: React.PointerEvent<HTMLCanvasElement>, commit = false) {
    if (!origin.current) return;
    const [x, y] = origin.current,
      [u, v] = point(e);
    const next = [...boxes, [x, y, u - x, v - y]];
    paint(next);
    if (commit) {
      setBoxes(next);
      origin.current = null;
    }
  }
  async function save() {
    setBusy(true);
    try {
      const image = canvas.current?.toDataURL().split(",")[1];
      if (image && image.length > 4194304)
        throw Error("Image exceeds 3 MB after masking. Crop it first.");
      await submit({
        source: mask(name.trim()),
        text: mask(text),
        image,
        file: draft.file,
        kind: draft.kind,
      });
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <small>
        <ShieldCheck /> Secret shield · Local preview
      </small>
      <h2>{draft.image ? "Mask sensitive areas" : "Review evidence"}</h2>
      {draft.image ? (
        <>
          <p>
            Drag across anything private. Only the flattened image will be
            added.
          </p>
          <canvas
            className="editor"
            ref={canvas}
            onPointerDown={(e) => {
              origin.current = point(e);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => draw(e)}
            onPointerUp={(e) => draw(e, true)}
          />
          <button
            disabled={!boxes.length}
            onClick={() => {
              setBoxes(boxes.slice(0, -1));
              paint(boxes.slice(0, -1));
            }}
          >
            <Undo2 /> Undo mask
          </button>
        </>
      ) : (
        <>
          <label>
            Source
            <input
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Logs or configuration
            <textarea
              rows={9}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={() => setText(mask(text))}
            />
          </label>
          <p>
            Common credentials are masked on blur. Review for private data that
            automatic rules can miss.
          </p>
        </>
      )}
      {err && <p role="alert">{err}</p>}
      <button
        className="primary"
        disabled={busy || !name.trim() || (draft.image ? !ready : !text.trim())}
        onClick={save}
      >
        Add to case <ArrowUpRight />
      </button>
    </>
  );
}
