import { useEffect, useRef } from "react";

// Project a bundle of torus-knot filaments. Sort short sections by depth
// so the strands pass behind one another without a WebGL dependency.
export default function Knot() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!,
      c = el.getContext("2d")!;
    c.scale(1.8, 1.8);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = -100,
      angle = 0,
      target = 0;
    function render(now: number) {
      if (!motion.matches) frame = requestAnimationFrame(render);
      if (now - last < 45) return;
      last = now;
      angle += (target - angle) * 0.09;
      const t = motion.matches ? 0 : now * 0.00036;
      const sin = Math.sin,
        cos = Math.cos;
      const count = 240,
        threads = 38;
      const segments: { depth: number; points: number[][] }[] = [];
      for (let i = 0; i <= count; i++) {
        const a = (i / count) * 2 * Math.PI,
          r = 1.56 + 0.62 * cos(3 * a + 0.3);
        const points = [];
        for (let k = 0; k < threads; k++) {
          const f = k / (threads - 1) - 0.5,
            spin = a * 5 + t * 0.42;
          const rad = r + f * (0.91 * cos(spin) + 0.19);
          const x = rad * cos(2 * a),
            y = rad * sin(2 * a),
            z = 1.02 * sin(3 * a + 0.3) + f * sin(spin);
          const tilt = 0.83 + sin(t) * 0.08 + angle;
          const h = y * cos(tilt) - z * sin(tilt),
            d = z * cos(tilt) + y * sin(tilt);
          const rot = -0.27 + 0.07 * cos(t);
          points.push([
            500 + 202 * (x * cos(rot) - h * sin(rot)),
            280 + 155 * (x * sin(rot) + h * cos(rot)),
            d,
          ]);
        }
        segments.push({ depth: points[19][2], points });
      }
      c.clearRect(0, 0, 1000, 600);
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const { points } of segments)
        for (const [x, y] of points) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      const scale = Math.min(890 / (x1 - x0), 525 / (y1 - y0));
      c.save();
      c.translate(500, 291);
      c.scale(scale, scale);
      c.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
      const order = Array.from({ length: count }, (_, i) => i).sort(
        (a, b) => segments[a].depth - segments[b].depth,
      );
      c.lineCap = "round";
      for (const i of order) {
        const a = segments[i].points,
          b = segments[i + 1].points;
        for (let k = 0; k < threads; k++) {
          c.beginPath();
          c.moveTo(a[k][0], a[k][1]);
          c.lineTo(b[k][0], b[k][1]);
          c.lineWidth = k === 11 ? 3.3 : 1.35;
          c.strokeStyle =
            k === 11
              ? "#ff4716"
              : "rgba(20,20,20," + (0.69 + 0.12 * a[k][2]) + ")";
          c.stroke();
        }
      }
      c.restore();
    }
    render(0);
    el.onpointermove = (e) =>
      (target = (e.offsetX / el.clientWidth - 0.5) * 0.55);
    el.onpointerleave = () => (target = 0);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={canvas} width="1800" height="1080" aria-hidden="true" />;
}
