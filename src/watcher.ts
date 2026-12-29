/** Local-only correlation. Both the terminal watcher and the browser demo use this module. */
type Action =
  | "start"
  | "edit"
  | "overlap"
  | "conflict"
  | "failed"
  | "passed"
  | "diagnosis"
  | "gap"
  | "stop";
export type WatchRow = {
  run: string;
  index: number;
  at: string;
  agent: string;
  action: Action;
  message: string;
  refs: number[];
};
type Edit = {
  row: WatchRow;
  path: string;
  from: number;
  to: number;
  removed: string[];
  reads: string[];
  baseline: string;
  revision: string;
};
type Signal = { row: WatchRow; edits: Edit[]; field?: string };
export const stream = "Agent watcher";
export const agentName = /^[a-zA-Z][a-zA-Z0-9_-]{0,23}$/;
const kinds = "start|edit|overlap|conflict|failed|passed|diagnosis|gap|stop";

export function encode(r: WatchRow) {
  return (
    r.at +
    " [watch/" +
    r.run +
    "/" +
    r.index +
    "] " +
    r.agent +
    " · " +
    r.action +
    " · " +
    r.message +
    (r.refs.length ? " [refs " + r.refs.join(",") + "]" : "")
  );
}
const pattern = new RegExp(
  "^([^ ]+) \\[watch/((?:demo|live)-[0-9a-f]{12})/(\\d+)\\] ([\\w-]{1,24}) · (" +
    kinds +
    ") · (.*?)(?: \\[refs ([\\d,]+)\\])?$",
);
export function decode(e: {
  source: string;
  text: string;
}): WatchRow | undefined {
  if (e.source !== stream) return;
  const m = pattern.exec(e.text);
  if (!m) return;
  return {
    at: m[1],
    run: m[2],
    index: Number(m[3]),
    agent: m[4],
    action: m[5] as Action,
    message: m[6],
    refs: m[7]?.split(",").map(Number) ?? [],
  };
}
// Recompute visibility for every replay/exclusion. Never show a derived claim
// when its cited observations have been removed or rolled out of the case.
export function timeline<T extends { source: string; text: string }>(
  events: T[],
) {
  const seen = new Set<string>();
  const result: { row: WatchRow; event: T }[] = [];
  for (const event of events) {
    const row = decode(event);
    if (
      !row ||
      seen.has(row.run + "/" + row.index) ||
      row.refs.some((ref) => !seen.has(row.run + "/" + ref))
    )
      continue;
    seen.add(row.run + "/" + row.index);
    result.push({ row, event });
  }
  return result;
}
function keys(lines: string[], read = false) {
  const rx = read
    ? /(?:\.([a-zA-Z_]\w{1,39})\b|\[\s*["']([a-zA-Z_]\w{1,39})["']\s*\])/g
    : /(?:[,{]|^)\s*["']?([a-zA-Z_]\w{1,39})["']?\s*:/gm;
  const names = new Set<string>();
  for (const m of lines.join("\n").matchAll(rx)) {
    const name = m[1] || m[2];
    if (!/^(?:sk_|ghp_|AIza|github_pat_)|[a-f0-9]{16}/i.test(name))
      names.add(name);
    if (names.size === 16) break;
  }
  return [...names];
}
function summary(names: string[]) {
  return names.slice(0, 4).join(", ") + (names.length > 4 ? " …" : "");
}
export function change(
  oldText: string | undefined,
  newText: string | undefined,
) {
  const split = (s: string | undefined) =>
    s ? s.replace(/\r\n/g, "\n").split("\n") : [];
  const a = split(oldText),
    b = split(newText);
  let start = 0,
    end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const prev = a.slice(start, a.length - end),
    next = b.slice(start, b.length - end);
  const before = keys(a),
    after = keys(b);
  const removed = before.filter((k) => !after.includes(k));
  const added = after.filter((k) => !before.includes(k));
  const reads = keys(next, true);
  const detail = [
    removed.length ? "removed key " + summary(removed) : "",
    added.length ? "added key " + summary(added) : "",
    reads.length ? "reads " + summary(reads) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    from: start + 1,
    to: start + Math.max(1, prev.length, next.length),
    removed,
    reads,
    detail,
  };
}
export class Detector {
  run: string;
  index = 0;
  rows: WatchRow[] = [];
  edits: Edit[] = [];
  signals: Signal[] = [];
  constructor(run: string) {
    this.run = run;
  }
  emit(agent: string, action: Action, message: string, refs: number[] = []) {
    const row = {
      run: this.run,
      index: ++this.index,
      at: new Date().toISOString(),
      agent,
      action,
      message: message.replace(/[\r\n\u2028\u2029]/g, " ").slice(0, 900),
      refs,
    };
    this.rows.push(row);
    return row;
  }
  drain() {
    return this.rows.splice(0);
  }
  prune() {
    const current = (edit: Edit) =>
      Date.now() - Date.parse(edit.row.at) <= 300000;
    this.edits = this.edits.filter(current).slice(-250);
    this.signals = this.signals
      .filter((s) => s.edits.every((e) => this.edits.includes(e)))
      .slice(-100);
  }
  edit(
    agent: string,
    path: string,
    oldText: string | undefined,
    newText: string | undefined,
    baseline: string,
    revision: string,
  ) {
    if (oldText === newText) return;
    const { from, to, removed, reads, detail } = change(oldText, newText);
    const label =
      oldText === undefined
        ? "Created"
        : newText === undefined
          ? "Deleted"
          : "Edited";
    const row = this.emit(
      agent,
      "edit",
      label +
        " " +
        path +
        " · L" +
        from +
        (to > from ? "–" + to : "") +
        (detail ? " · " + detail : ""),
    );
    const edit = { row, path, from, to, removed, reads, baseline, revision };
    this.edits = this.edits.filter(
      (e) => e.row.agent !== agent || e.path !== path,
    );
    this.prune();
    let emitted = 0;
    for (const e of this.edits.slice().reverse()) {
      if (
        agent === e.row.agent ||
        agent === "Unattributed" ||
        e.row.agent === "Unattributed"
      )
        continue;
      const refs = [e.row.index, row.index];
      const [writer, reader] = e.removed.some((k) => reads.includes(k))
        ? [e, edit]
        : [edit, e];
      const field = writer.removed.find((k) => reader.reads.includes(k));
      if (field) {
        const signal = this.emit(
          "Twine",
          "conflict",
          writer.row.agent +
            " removed “" +
            field +
            "” in " +
            writer.path +
            " while " +
            reader.row.agent +
            " reads it in " +
            reader.path +
            ". Check the interface.",
          refs,
        );
        this.signals.push({ row: signal, edits: [writer, reader], field });
      } else if (
        e.path === path &&
        revision !== e.revision &&
        (baseline !== e.baseline || (e.from <= to && from <= e.to))
      ) {
        const message =
          baseline === e.baseline
            ? "edited overlapping line ranges in "
            : "changed the same path from different baselines in ";
        const signal = this.emit(
          "Twine",
          "overlap",
          e.row.agent +
            " and " +
            agent +
            " " +
            message +
            path +
            ". Compare versions before merging.",
          refs,
        );
        this.signals.push({ row: signal, edits: [e, edit] });
      } else continue;
      if (++emitted >= 4) break;
    }
    this.edits.push(edit);
  }
  log(agent: string, path: string, line: string) {
    // Ignore zero counts and timings such as "500 ms" in test summaries.
    const result = line.replace(
      /\b0\s+(?:passed|failed|failures?|errors?)\b/gi,
      "",
    );
    const error =
      /\b(KeyError|TypeError|AssertionError|ReferenceError|AttributeError|SyntaxError|FAIL(?:ED|URES?)?|ERRORS?|FATAL|panic|exception|timeout|(?:HTTP(?:\/[12](?:\.\d)?)? |status[=: ]+)[45]\d\d)\b/i.exec(
        result,
      );
    const pass = /\b(?:PASS(?:ED)?|tests? succeeded|build succeeded)\b/i.test(
      result,
    );
    if (!error && !pass) return;
    this.prune();
    if (!error) {
      this.emit(agent, "passed", path + " reported a passing check.");
      return;
    }
    const mentions = (field: string) =>
      new RegExp("\\b" + field + "\\b").test(line);
    const signal = this.signals
      .slice()
      .reverse()
      .find(
        (s) =>
          s.field &&
          mentions(s.field) &&
          s.edits.some((e) => e.row.agent === agent),
      );
    const failed = this.emit(
      agent,
      "failed",
      path +
        " reported " +
        error[1] +
        (signal ? " for “" + signal.field + "”" : "") +
        ".",
    );
    if (signal) {
      const [writer, reader] = signal.edits;
      this.emit(
        "Twine",
        "diagnosis",
        "Likely interface mismatch. " +
          writer.row.agent +
          " removed “" +
          signal.field +
          "” but " +
          reader.row.agent +
          " still reads it. " +
          agent +
          " reported " +
          error[1] +
          " for that field. Verify the response and rerun the failing check.",
        [...signal.row.refs, failed.index],
      );
      return;
    }
    const related = this.edits
      .slice()
      .reverse()
      .find((e) => line.includes(e.path) || e.removed.some(mentions));
    this.emit(
      "Twine",
      "diagnosis",
      related
        ? "The failure mentions a recent change in " +
            related.path +
            ". Check that edit first. Causation is unverified."
        : "No matching edit found for " +
            agent +
            "’s " +
            error[1] +
            ". Inspect the failing check before changing code.",
      related ? [related.row.index, failed.index] : [failed.index],
    );
  }
}
