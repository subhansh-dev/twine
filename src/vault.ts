import { openDB, type DBSchema } from "idb";
import type { Evidence, Report } from "./api";
export type Entry = {
  id: string;
  name: string;
  saved: number;
  count: number;
  images: number;
  summary: string;
  signals: string[];
};
export type Archive = { events: Evidence[]; report?: Report };
interface Vault extends DBSchema {
  index: { key: string; value: Entry };
  records: { key: string; value: Archive };
}

export function signals(events: Evidence[]) {
  const result = new Set<string>();
  for (const e of events) {
    if (
      e.image ||
      !/\b(error|failed|exception|expired|[45]\d\d|fatal|denied|timeout|timed out|exceeded|panic|refused|unavailable)\b/i.test(
        e.text,
      )
    )
      continue;
    const message = e.text
      .toLowerCase()
      .replace(
        /\d{4}-\d\d-\d\d[t ]\d\d:\d\d:\d\d(?:\.\d+)?(?:z|[+-]\d\d:\d\d)?/g,
        "",
      )
      .replace(/(?:request[_ -]?id|trace[_ -]?id|req)["\s:=]+[\w.-]+/g, "")
      .replace(/\b[a-f0-9-]{8,}\b/g, "*")
      .replace(/\b\d+(?:\.\d+)?\s*(ms|seconds?)\b/g, "* $1")
      .replace(/\s+/g, " ")
      .trim();
    result.add(e.source.toLowerCase() + " / " + message.slice(0, 170));
  }
  return [...result].sort();
}
export function match(entries: Entry[], events: Evidence[]) {
  const now = new Set(signals(events));
  return entries
    .map((item) => {
      const shared = item.signals.filter((s) => now.has(s));
      const total = new Set([...now, ...item.signals]).size;
      return { item, shared, total, ratio: shared.length / (total || 1) };
    })
    .filter((m) => m.shared.length)
    .sort((a, b) => b.ratio - a.ratio || b.shared.length - a.shared.length);
}

function connect() {
  return openDB<Vault>("twine-history", 1, {
    upgrade(db) {
      db.createObjectStore("index");
      db.createObjectStore("records");
    },
  });
}
export async function listSaved() {
  const db = await connect();
  try {
    return (await db.getAll("index")).sort((a, b) => b.saved - a.saved);
  } finally {
    db.close();
  }
}
export async function loadSaved(id: string) {
  const db = await connect();
  try {
    return await db.get("records", id);
  } finally {
    db.close();
  }
}
export async function persist(id: string, data?: Archive, name = "") {
  const db = await connect();
  try {
    const tx = db.transaction(["index", "records"], "readwrite");
    const index = tx.objectStore("index"),
      records = tx.objectStore("records");
    if (data) {
      const { events, report } = data;
      const entry = {
        id,
        name,
        saved: Date.now(),
        count: events.length,
        images: events.filter((e) => e.image).length,
        signals: signals(events),
        summary: report?.result.summary ?? "",
      };
      await Promise.all([index.put(entry, id), records.put(data, id), tx.done]);
    } else await Promise.all([index.delete(id), records.delete(id), tx.done]);
  } finally {
    db.close();
  }
}
