import { useId, useMemo, useState } from "react";
import { Graph, layout } from "@dagrejs/dagre";
import {
  Activity,
  Database,
  ShieldCheck,
  Box,
  Globe,
  GitBranch,
  ScanLine,
  ArrowUpRight,
  X,
  Network,
  List as ListIcon,
} from "lucide-react";
import type { Evidence, Report } from "./api";
import "./trace.css";

type Vertex = {
  name: string;
  detail: string;
  records: Evidence[];
  signal: boolean;
};
type Arc = { from: string; to: string; kind: string; records: Evidence[] };
export const issue = (e: Evidence) =>
  /\b(?:[45]\d\d|timeout|timed out|expired|exceeded|error|failed|panic|fatal|denied|exception)\b/i.test(
    e.text,
  );
const icons: Record<string, typeof Activity> = {
  Auth: ShieldCheck,
  Database,
  Inventory: Box,
  Gateway: Globe,
  Deploy: GitBranch,
  Screen: ScanLine,
};

function assemble(events: Evidence[], report?: Report) {
  const vertices = new Map<string, Vertex>();
  const arcs = new Map<string, Arc>();
  const idFor = new Map<string, string>();
  const graph = new Graph().setGraph({
    rankdir: "LR",
    ranksep: 70,
    nodesep: 36,
    marginx: 28,
    marginy: 26,
  });
  function put(name: string, detail: string, records: Evidence[], key = name) {
    if (!idFor.has(key)) idFor.set(key, "n" + idFor.size);
    const id = idFor.get(key)!;
    const list = vertices.get(id)?.records || [];
    list.push(...records);
    vertices.set(id, {
      name,
      detail,
      records: list,
      signal: !!vertices.get(id)?.signal || records.some(issue),
    });
    return id;
  }
  function connect(
    from: string,
    to: string,
    kind: string,
    records: Evidence[],
  ) {
    if (from === to) return;
    const id = from + "-" + to;
    const arc = arcs.get(id) || { from, to, kind, records: [] };
    arc.records.push(...records);
    arcs.set(id, arc);
  }
  if (report) {
    const refs = (ids: string[]) =>
      report.snapshot.filter((e) => ids.includes(e.id));
    let prior = "";
    report.result.steps.forEach((step, i) => {
      const rows = refs(step.refs);
      const id = put(
        rows[0]?.source || "Evidence",
        step.label,
        rows,
        "step" + i,
      );
      if (prior && step.link !== "evidence gap")
        connect(prior, id, step.link, [
          ...vertices.get(prior)!.records,
          ...rows,
        ]);
      prior = id;
    });
    report.result.alternatives.forEach((a, i) => {
      const rows = refs([...a.refs, ...a.against]);
      const id = put(
        "Alternative " + (i + 1),
        a.label,
        rows,
        "alternative" + i,
      );
      const target = [...vertices].find(
        ([key, v]) =>
          key !== id && v.records.some((e) => a.refs.includes(e.id)),
      );
      if (target) connect(id, target[0], "alternative", rows);
    });
  } else {
    const previous = new Map<string, { id: string; row: Evidence }>();
    for (const e of events) {
      const id = put(e.source, "", [e]);
      if (!e.req) continue;
      const last = previous.get(e.req);
      if (last) connect(last.id, id, "request", [last.row, e]);
      previous.set(e.req, { id, row: e });
    }
  }
  const clipped = vertices.size > 24 || arcs.size > 72;
  if (clipped) return { clipped, vertices, arcs, graph };
  const connected = new Set([...arcs.values()].flatMap((a) => [a.from, a.to]));
  const loose: string[] = [];
  const height = report ? 108 : 80;
  for (const id of vertices.keys()) {
    if (connected.has(id)) graph.setNode(id, { width: 166, height });
    else loose.push(id);
  }
  for (const a of arcs.values()) graph.setEdge(a.from, a.to, {});
  if (connected.size) layout(graph);
  if (loose.length) {
    const size = graph.graph();
    const columns = Math.min(5, loose.length);
    const offset = size.height || 10;
    size.width = Math.max(size.width || 0, columns * 190 + 32);
    size.height =
      offset + Math.ceil(loose.length / columns) * (height + 20) + 12;
    loose.forEach((id, i) =>
      graph.setNode(id, {
        width: 166,
        height,
        x: 111 + 190 * (i % columns),
        y: offset + height / 2 + Math.floor(i / columns) * (height + 20),
      }),
    );
  }
  return { clipped, vertices, arcs, graph };
}

export function Trace({
  events,
  open,
  report,
  replay,
  initialZoom = 1,
}: {
  events: Evidence[];
  open: (e: Evidence) => void;
  report?: Report;
  replay: boolean;
  initialZoom?: number;
}) {
  const arrowId = useId();
  const [picked, pick] = useState("");
  const [panel, select] = useState("");
  const [tab, change] = useState("auto");
  const [listView, listMode] = useState(false);
  const [zoom, scale] = useState(initialZoom);
  const groups = useMemo(() => {
    const map = new Map<string, Evidence[]>();
    for (const e of events)
      if (e.req) {
        if (!map.has(e.req)) map.set(e.req, []);
        map.get(e.req)!.push(e);
      }
    return map;
  }, [events]);
  const diagnosis = !!report?.result.steps.length && tab !== "services";
  const request = !diagnosis && groups.has(picked) ? picked : "";
  const records = request ? groups.get(request)! : events;
  const { vertices, arcs, graph, clipped } = useMemo(
    () => assemble(records, diagnosis ? report : undefined),
    [records, diagnosis, report],
  );
  const latest = records[records.length - 1];
  const current = vertices.get(panel) || arcs.get(panel);
  const unique = Array.from(new Set(current?.records || []));
  const errors = [...groups.values()].filter((rows) => rows.some(issue)).length;
  function reset() {
    select("");
    scale(initialZoom);
  }
  function inspect(key: string) {
    select(key === panel ? "" : key);
  }
  if (!events.length)
    return <p className="note">Select evidence to draw the map.</p>;
  const width = graph.graph().width || 1,
    height = graph.graph().height || 1;
  return (
    <section className="flow" aria-label="Incident map">
      <div className="flowbar">
        <div className="flowtabs">
          <button
            aria-pressed={!diagnosis && !listView}
            onClick={() => {
              change("services");
              listMode(false);
              reset();
            }}
          >
            <Network /> Service map
          </button>
          <button
            aria-pressed={!diagnosis && listView}
            onClick={() => {
              change("services");
              listMode(true);
              select("");
            }}
          >
            <ListIcon /> List
          </button>
          {report?.result.steps.length ? (
            <button
              aria-pressed={diagnosis}
              onClick={() => {
                change("report");
                listMode(false);
                reset();
              }}
            >
              <GitBranch /> Gemma path
            </button>
          ) : null}
        </div>
        {!diagnosis && groups.size > 0 && (
          <select
            aria-label="Inspect request"
            value={request}
            onChange={(e) => {
              pick(e.target.value);
              reset();
            }}
          >
            <option value="">All requests ({groups.size})</option>
            {[...groups]
              .sort(
                (a, b) => Number(b[1].some(issue)) - Number(a[1].some(issue)),
              )
              .map(([req, rows]) => (
                <option key={req} value={req}>
                  {req} · {rows.some(issue) ? "Alert" : "Trace"} · {rows.length}{" "}
                  events
                </option>
              ))}
          </select>
        )}
        {!(listView && !diagnosis) && (
          <div className="zoom">
            <button
              aria-label="Zoom out"
              onClick={() => scale(Math.max(0.65, zoom - 0.15))}
            >
              −
            </button>
            <button title="Reset zoom" onClick={() => scale(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <button
              aria-label="Zoom in"
              onClick={() => scale(Math.min(2, zoom + 0.15))}
            >
              +
            </button>
          </div>
        )}
      </div>
      {listView && !diagnosis ? (
        <ol className="flow-list" aria-label="Ordered evidence list">
          {records.map((e) => (
            <li key={e.id}>
              <button
                className={issue(e) ? "flag" : ""}
                onClick={() => open(e)}
              >
                <small>
                  #{e.seq} · {e.source} ·{" "}
                  {e.at ? e.at.slice(11, 23) + " UTC" : "Untimed"}
                  {e.req ? " · " + e.req : ""}
                  {issue(e) ? " · Flagged" : ""}
                </small>
                <span>{e.image ? "Screenshot attachment" : e.text}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : clipped ? (
        <p>
          This selection is too large to plot. Select one request or fewer
          sources.
        </p>
      ) : (
        <div
          className="surface"
          tabIndex={0}
          aria-label="Scrollable service graph"
        >
          <div
            className="bounds"
            style={{ width: width * zoom, height: height * zoom }}
          >
            <div
              className="drawing"
              style={{ width, height, transform: "scale(" + zoom + ")" }}
            >
              <svg width={width} height={height} aria-label="Event links">
                <defs>
                  <marker
                    id={arrowId}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
                  </marker>
                </defs>
                {[...arcs].map(([key, a]) => {
                  const pts = graph.edge(a.from, a.to).points as {
                    x: number;
                    y: number;
                  }[];
                  const d = pts
                    .map((p, i) => (i ? "L" : "M") + p.x + " " + p.y)
                    .join(" ");
                  const hot = a.records.some(issue);
                  const inferred = !["request", "shared request"].includes(
                    a.kind,
                  );
                  return (
                    <g
                      className={
                        "link " +
                        (hot ? "alert " : "") +
                        (panel === key ? "highlight " : "") +
                        (inferred ? "inferred" : "")
                      }
                      key={key}
                      onClick={() => inspect(key)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (["Enter", " "].includes(e.key)) {
                          e.preventDefault();
                          inspect(key);
                        }
                      }}
                      aria-label={
                        vertices.get(a.from)!.name +
                        " to " +
                        vertices.get(a.to)!.name +
                        " · " +
                        a.kind
                      }
                    >
                      <path
                        d={d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth="18"
                      />
                      <path
                        d={d}
                        className="wire"
                        markerEnd={`url(#${arrowId})`}
                      />
                      {(!replay || a.records.includes(latest)) && (
                        <path d={d} className="packet" key={latest.id} />
                      )}
                    </g>
                  );
                })}
              </svg>
              {[...vertices].map(([key, v]) => {
                const n = graph.node(key);
                const Icon = Object.hasOwn(icons, v.name)
                  ? icons[v.name]
                  : Activity;
                const count = v.records.filter(issue).length;
                const pulse = replay && v.records.includes(latest);
                return (
                  <button
                    className={
                      "vertex " +
                      (v.signal ? "alert " : "") +
                      (pulse ? "arrived" : "")
                    }
                    aria-pressed={panel === key}
                    onClick={() => inspect(key)}
                    key={key}
                    style={{
                      left: n.x - n.width / 2,
                      top: n.y - n.height / 2,
                      width: n.width,
                      height: n.height,
                    }}
                  >
                    <span>
                      <Icon />
                      {v.name}
                      <ArrowUpRight />
                    </span>
                    {v.detail ? (
                      <strong>{v.detail}</strong>
                    ) : (
                      <small>
                        {v.records.length} event
                        {v.records.length !== 1 ? "s" : ""}{" "}
                        {count ? " / " + count + " flagged" : ""}
                      </small>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <div className="legend">
        <small>
          {diagnosis
            ? "Solid · shared ID / dashed · interpretation"
            : groups.size
              ? errors + " of " + groups.size + " requests flagged"
              : "No request IDs detected"}
        </small>
        <span>
          {diagnosis
            ? "Select a step to inspect its citations."
            : listView
              ? "Flags mark potential errors. Select a record to inspect it."
              : "Links follow shared request IDs. Orange flags possible errors."}
        </span>
      </div>
      {current && (
        <div className="drill">
          <div className="row">
            <strong>
              {"name" in current
                ? current.name
                : vertices.get(current.from)!.name +
                  " → " +
                  vertices.get(current.to)!.name +
                  " · " +
                  current.kind}
            </strong>
            <button aria-label="Close graph details" onClick={() => select("")}>
              <X />
            </button>
          </div>
          {"detail" in current && current.detail && <p>{current.detail}</p>}
          {unique.map((e) => (
            <button key={e.id} onClick={() => open(e)}>
              <small>
                #{e.seq} {e.req}
              </small>
              {e.text}
              <ArrowUpRight />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
