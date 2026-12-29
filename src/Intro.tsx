import { useEffect, useState } from "react";
import { SkipForward } from "lucide-react";

export function useIntro(active: boolean) {
  const [playing, set] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    if (!playing) return;
    if (active) {
      set(false);
      return;
    }
    const stop = () => set(false);
    const timer = window.setTimeout(stop, 2450);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", stop);
    window.addEventListener("keydown", stop, true);
    window.addEventListener("wheel", stop, { passive: true });
    return () => {
      clearTimeout(timer);
      media.removeEventListener("change", stop);
      window.removeEventListener("keydown", stop, true);
      window.removeEventListener("wheel", stop);
    };
  }, [playing, active]);
  return {
    intro: playing && !active,
    skip: () => set(false),
    replay: () => {
      if (!active && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        set(true);
    },
  };
}

const paths = [
  "M4 31C4 15 18 5 28 5C43 5 38 22 22 22S1 39 16 39C26 39 40 29 40 13",
  "M6 21C9 7 21 11 22 22S35 37 38 23",
];
export function Intro({ skip }: { skip: () => void }) {
  return (
    <button
      type="button"
      className="boot"
      onClick={skip}
      aria-label="Skip Twine intro"
    >
      <span className="boot-rail" aria-hidden="true">
        <span>Twine / Incident intelligence</span>
        <span>
          Skip intro <SkipForward />
        </span>
      </span>
      <span className="boot-track" aria-hidden="true" />
      <span className="boot-lockup" aria-hidden="true">
        <svg
          className="boot-mark"
          viewBox="0 0 44 44"
          fill="none"
          strokeWidth="5.5"
        >
          {paths.map((d, i) => (
            <g key={i}>
              <path d={d} pathLength="1" className="boot-lead" />
              <path d={d} pathLength="1" className="boot-follow" />
            </g>
          ))}
        </svg>
        <span className="boot-word">
          <span>twine</span>
        </span>
      </span>
      <span className="boot-stitches" aria-hidden="true" />
    </button>
  );
}
