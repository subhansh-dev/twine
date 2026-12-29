import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  GitCompareArrows,
  FileCode2,
  Radio,
  TriangleAlert,
  Activity,
  CircleCheck,
} from "lucide-react";
import type { Evidence } from "./api";
import { Detector, encode, timeline, type WatchRow } from "./watcher";
import "./watcher.css";

export function WatchSetup({ id }: { id: string }) {
  const [copied, set] = useState("");
  const [shared, choose] = useState(false);
  const [error, warn] = useState(false);
  const prefix =
    "node watch.mjs --case " +
    id +
    (location.port && location.port !== "8740"
      ? " --port " + location.port
      : "");
  const start =
    prefix +
    (shared
      ? ' --shared "../project" --log "Unattributed=tests.log"'
      : ' --agent "Claude=../backend-worktree" --agent "Codex=../frontend-worktree" --log "Codex=tests.log"');
  function snippet(cmd: string, name: string) {
    return (
      <div className="watch-code">
        <code>{cmd}</code>
        <button
          aria-label={"Copy " + name}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(cmd);
              set(cmd);
              warn(false);
            } catch {
              warn(true);
            }
          }}
        >
          {cmd === copied ? <Check /> : <Copy />}
        </button>
      </div>
    );
  }
  return (
    <div className="watch-setup">
      <small>
        <Radio /> Agent watcher / Local only
      </small>
      <h2>
        Watch a workspace<span>.</span>
      </h2>
      <div className="actions">
        <button aria-pressed={!shared} onClick={() => choose(false)}>
          Separate folders
        </button>
        <button aria-pressed={shared} onClick={() => choose(true)}>
          Shared folder
        </button>
      </div>
      <p>
        {shared
          ? "Twine labels shared edits Unattributed. A file change alone cannot identify the editor."
          : "Give each agent its own worktree. Twine attributes edits to the folder label, so keep other editors out of that folder."}
      </p>
      <h3>1. Start the watcher</h3>
      <p>
        In Twine’s folder, run this with Node 24 after replacing the sample
        paths. The log path is relative to its agent’s folder. Omit{" "}
        <code>--log</code> to watch edits only.
      </p>
      {snippet(start, "watch command")}
      <p>
        Start before editing. Check output must be appended to the named log.
        Stop with Ctrl+C. Pausing this page only freezes the display.
      </p>
      <h3>2. Read the latest finding</h3>
      <p>
        Run this from another terminal in Twine’s folder. Anyone with the case
        ID and local access can read the case.
      </p>
      {snippet(prefix + " --why", "finding command")}
      {error && (
        <p role="alert">
          Clipboard unavailable. Select and copy the command above.
        </p>
      )}
      <p className="note">
        Twine samples supported source files about once a second. Events contain
        paths, line ranges, selected identifiers and error categories. Only
        watch non-sensitive projects. Detection runs locally without a model.
      </p>
    </div>
  );
}

export async function simulate(send: (text: string) => Promise<void>) {
  const d = new Detector(
    "demo-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12),
  );
  const flush = async () => send(d.drain().map(encode).join("\n"));
  const pause = () => new Promise((resolve) => setTimeout(resolve, 850));
  d.emit("Claude", "start", "Demo · API worktree");
  d.emit("Codex", "start", "Demo · Web worktree");
  await flush();
  await pause();
  d.edit(
    "Claude",
    "api/session.py",
    'return {"access_token": value}',
    'return {"token": value}',
    "base",
    "api",
  );
  await flush();
  await pause();
  d.edit(
    "Codex",
    "web/login.ts",
    "return response.user",
    "return response.access_token",
    "base",
    "web",
  );
  await flush();
  await pause();
  d.log("Codex", "tests.log", "TypeError: access_token is undefined");
  await flush();
}

const icons = {
  start: Radio,
  edit: FileCode2,
  overlap: GitCompareArrows,
  conflict: GitCompareArrows,
  failed: TriangleAlert,
  passed: CircleCheck,
  diagnosis: Activity,
  gap: TriangleAlert,
  stop: Radio,
};
export function ActivityFeed({
  events,
  open,
  replay,
}: {
  events: Evidence[];
  open: (e: Evidence) => void;
  replay: boolean;
}) {
  const rows = timeline(events);
  const [run, setRun] = useState("");
  const runs = [...new Set(rows.map((e) => e.row.run))].reverse();
  const session = runs.includes(run) ? run : runs[0];
  if (!session) return null;
  const list = rows.filter((r) => r.row.run === session);
  const demo = session.startsWith("demo-");
  const latest = list
    .slice()
    .reverse()
    .find(({ row }) =>
      ["conflict", "overlap", "diagnosis"].includes(row.action),
    );
  const label = (row: WatchRow) => row.at.slice(11, 19);
  const last = list[list.length - 1].row;
  const after = latest
    ? list.filter(
        ({ row }) =>
          row.index > latest.row.index &&
          ["passed", "edit", "failed"].includes(row.action),
      ).length
    : 0;
  const byId = new Map(list.map((e) => [e.row.index, e.event]));
  return (
    <section className="watch-feed" aria-label="Agent timeline">
      <div className="watch-head">
        <small>
          <Radio />
          {demo ? "Simulated worktrees" : "Workspace observations"} /{" "}
          {replay
            ? "Replay"
            : demo
              ? "Demo"
              : last.action === "stop"
                ? "Stopped"
                : "Local"}
        </small>
        {runs.length > 1 && (
          <select
            aria-label="Watcher session"
            value={session}
            onChange={(e) => setRun(e.target.value)}
          >
            {runs.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )}
        <small>{list.length} observations · UTC</small>
      </div>
      <div className="watch-body">
        <ol
          className="watch-events"
          key={session}
          aria-label="Recent watcher events"
        >
          {list
            .slice(-80)
            .reverse()
            .map(({ event, row }) => {
              const Icon = icons[row.action];
              return (
                <li key={event.id} data-action={row.action}>
                  <button onClick={() => open(event)}>
                    <time>{label(row)}</time>
                    <Icon />
                    <b>{row.agent}</b>
                    <span>
                      {row.action === "diagnosis"
                        ? "Local diagnosis recorded"
                        : row.message}
                    </span>
                    <ArrowUpRight />
                  </button>
                </li>
              );
            })}
        </ol>
        <div className="watch-finding" role="status">
          {latest ? (
            <>
              <small>
                <Activity />{" "}
                {latest.row.action === "diagnosis"
                  ? "Local diagnosis"
                  : "Potential conflict"}{" "}
                · {label(latest.row)}
              </small>
              <p>{latest.row.message}</p>
              <div className="cites">
                {latest.row.refs.map((ref) => {
                  const source = byId.get(ref)!;
                  return (
                    <button key={ref} onClick={() => open(source)}>
                      #{source.seq}{" "}
                      {list.find((e) => e.row.index === ref)?.row.agent}{" "}
                      <ArrowUpRight />
                    </button>
                  );
                })}
              </div>
              {after > 0 && (
                <p className="note">
                  Later activity recorded. Check the new evidence before acting
                  on this finding.
                </p>
              )}
            </>
          ) : (
            <>
              <small>
                <Activity /> Local checks
              </small>
              <p>
                No conflict or matching failure in the selected observations.
              </p>
            </>
          )}
          <small className="watch-caption">
            {demo
              ? "Simulated inputs · Real detection rules"
              : "Workspace labels · Rule-based inference"}
          </small>
        </div>
      </div>
      <div className="legend">
        <span>
          Newest first{list.length > 80 ? " · Last 80 shown" : ""}. Select a row
          to inspect its evidence.
        </span>
        <span>
          {demo
            ? "No repository accessed."
            : "Labels identify folders, not verified authors."}
        </span>
      </div>
    </section>
  );
}
