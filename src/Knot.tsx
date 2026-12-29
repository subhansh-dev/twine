import { useEffect, useRef, useState } from "react";
import { Move3d, Pause, Play, RotateCcw } from "lucide-react";
import { createStrands } from "./strand";

export default function Knot({ covered }: { covered: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [available, ready] = useState(false);
  const [paused, pause] = useState(false);
  const [reduced, reduce] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const motion = useRef({ paused, reduced, covered });
  const requestDraw = useRef<() => void>(() => {});
  const angle = useRef({ yaw: 0, pitch: 0, x: 0, y: 0 });
  useEffect(() => {
    motion.current = { paused, reduced, covered };
    requestDraw.current();
  }, [paused, reduced, covered]);
  useEffect(() => {
    const el = canvas.current!;
    let renderer = createStrands(el);
    if (!renderer) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    function preference() {
      reduce(media.matches);
    }
    let frame = 0,
      last = 0,
      elapsed = 0,
      visible = true;
    let pointer: number | null = null,
      px = 0,
      py = 0;
    const a = angle.current;
    function draw(now: number) {
      frame = 0;
      if (!renderer || !visible || document.hidden) return;
      const { paused, reduced, covered } = motion.current;
      const moving = !paused && !reduced && !covered;
      if (moving && now - last < 1000 / 50) {
        request();
        return;
      }
      const delta = last ? Math.min((now - last) / 1000, 0.06) : 0;
      last = now;
      if (moving && pointer === null) elapsed += delta;
      const follow = !moving || pointer !== null ? 1 : 1 - Math.exp(-8 * delta);
      a.yaw += (a.x - a.yaw) * follow;
      a.pitch += (a.y - a.pitch) * follow;
      renderer.draw(elapsed, a.yaw, a.pitch);
      if (moving) request();
    }
    function request() {
      if (!frame && visible && !document.hidden && renderer)
        frame = requestAnimationFrame(draw);
    }
    requestDraw.current = request;
    function resize() {
      const dpr = Math.min(
        2,
        devicePixelRatio || 1,
        1800 / Math.max(1, el.clientWidth),
      );
      el.width = Math.max(1, Math.round(el.clientWidth * dpr));
      el.height = Math.max(1, Math.round(el.clientHeight * dpr));
      request();
    }
    function down(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return;
      pointer = e.pointerId;
      px = e.clientX;
      py = e.clientY;
      el.setPointerCapture(pointer);
      el.dataset.dragging = "true";
    }
    function move(e: PointerEvent) {
      if (pointer === e.pointerId) {
        a.x += (e.clientX - px) * 0.009;
        a.y = Math.max(-1.1, Math.min(1.1, a.y + (e.clientY - py) * 0.008));
        px = e.clientX;
        py = e.clientY;
        request();
      } else if (
        pointer === null &&
        e.pointerType === "mouse" &&
        !motion.current.paused &&
        !motion.current.reduced
      ) {
        a.x = (e.offsetX / el.clientWidth - 0.5) * 0.85;
        a.y = (e.offsetY / el.clientHeight - 0.5) * 0.58;
      }
    }
    function up(e: PointerEvent) {
      if (pointer !== e.pointerId) return;
      pointer = null;
      delete el.dataset.dragging;
      if (!motion.current.paused && !motion.current.reduced) reset();
    }
    function reset() {
      a.x = 0;
      a.y = 0;
      request();
    }
    function leave() {
      if (pointer === null && !motion.current.paused && !motion.current.reduced)
        reset();
    }
    function lost(e: Event) {
      e.preventDefault();
      renderer = undefined;
      ready(false);
    }
    function restore() {
      renderer = createStrands(el);
      ready(!!renderer);
      resize();
    }
    const size = new ResizeObserver(resize);
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      request();
    });
    size.observe(el);
    view.observe(el);
    resize();
    ready(true);
    media.addEventListener("change", preference);
    document.addEventListener("visibilitychange", request);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("webglcontextlost", lost);
    el.addEventListener("webglcontextrestored", restore);
    return () => {
      requestDraw.current = () => {};
      cancelAnimationFrame(frame);
      size.disconnect();
      view.disconnect();
      renderer?.dispose();
      media.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", request);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("lostpointercapture", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("webglcontextlost", lost);
      el.removeEventListener("webglcontextrestored", restore);
    };
  }, []);
  return (
    <figure className="sculpture">
      <div className="strand-stage">
        <canvas
          ref={canvas}
          className={available ? "rendered" : ""}
          aria-hidden="true"
        />
      </div>
      <figcaption>
        {available ? (
          <div className="strand-tools">
            {!reduced && (
              <button
                type="button"
                aria-label={
                  paused ? "Play knot animation" : "Pause knot animation"
                }
                onClick={() => pause(!paused)}
              >
                {paused ? <Play /> : <Pause />}
              </button>
            )}
            <button
              type="button"
              aria-label="Reset knot position"
              onClick={() => {
                Object.assign(angle.current, { yaw: 0, pitch: 0, x: 0, y: 0 });
                requestDraw.current();
              }}
            >
              <RotateCcw />
            </button>
            <small>
              <Move3d /> Drag to rotate
            </small>
          </div>
        ) : (
          <span />
        )}
        <small>Fig. 01 &nbsp; / &nbsp; Parallel worktrees</small>
      </figcaption>
    </figure>
  );
}
