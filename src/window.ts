import type { Evidence } from "./api";
const encoder = new TextEncoder();
const budget = 36000;
const failure =
  /\b(?:[45]\d\d|timeout|timed out|failed|error|expired|refused|denied|exception|fatal|panic|exceeded)\b/i;
const change = /deploy|release|config|commit|diff|github/i;

/** Rank only the user's selected rows. A preview must precede every call. */
export function planWindow(events: Evidence[], question: string) {
  const sizes = events.map((e) => encoder.encode(e.text).length + 150);
  const bytes = sizes.reduce((a, b) => a + b, 0);
  if (bytes <= budget)
    return { rows: events, omitted: [] as Evidence[], bytes };
  const refs = new Set<string>();
  const explicit = new Set<string>();
  const q = question.toLowerCase();
  const priorities = events.map((e, i) => {
    if (e.req && q.includes(e.req.toLowerCase())) explicit.add(e.req);
    if (e.image) return 100;
    if (change.test(e.source) || e.kind === "diff" || e.kind === "deploy")
      return 82;
    if (failure.test(e.text)) {
      if (e.req) refs.add(e.req);
      return 66;
    }
    if (change.test(e.text)) return 76;
    return 1;
  });
  const seen = new Set<string>(),
    healthy = new Set<string>();
  const ranked = events
    .map((e, i) => {
      let rank = priorities[i];
      const signature =
        e.source + "|" + e.text.replace(/\b[a-f0-9]{7,}\b/gi, "#");
      if (rank > 1 && !e.image && seen.has(signature)) rank -= 25;
      seen.add(signature);
      if (e.req && explicit.has(e.req)) rank = 96;
      else if (e.req && refs.has(e.req)) rank = Math.max(54, rank);
      if (
        rank === 1 &&
        /(succeeded|healthy|\b200\b|success)/i.test(e.text) &&
        !healthy.has(e.source)
      ) {
        healthy.add(e.source);
        rank = 65;
      }
      if (rank === 1 && (priorities[i - 1] >= 66 || priorities[i + 1] >= 66))
        rank = 30;
      return { rank, i };
    })
    .sort((a, b) => b.rank - a.rank || b.i - a.i);
  let used = 0;
  const take = new Set<number>();
  for (const { i } of ranked)
    if (used + sizes[i] <= budget) {
      take.add(i);
      used += sizes[i];
    }
  return {
    rows: events.filter((_, i) => take.has(i)),
    omitted: events.filter((_, i) => !take.has(i)),
    bytes: used,
  };
}
