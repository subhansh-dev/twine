import { Experiment } from "./Experiment";
import { Github } from "./Github";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowUp,
  Plus,
  Paperclip,
  Play,
  Pause,
  RotateCcw,
  ShieldCheck,
  FileText,
  X,
  ScanLine,
  Trash2,
  Bookmark,
  FlaskConical,
  Radio,
} from "lucide-react";
import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import Knot from "./Knot";
import { Trace, issue } from "./Trace";
import {
  api,
  mask,
  screenshot,
  type Batch,
  type Evidence,
  type Report,
} from "./api";
import { Editor, type Draft } from "./Editor";
import Result, { Excerpt } from "./Report";
import { planWindow } from "./window";
import Library from "./Library";
import { listSaved, match, type Entry, type Archive } from "./vault";
import "./release.css";
import { WatchSetup, ActivityFeed, simulate } from "./AgentTimeline";
import { stream, timeline, decode } from "./watcher";
import { Intro, useIntro } from "./Intro";
import "./motion.css";

type Mode =
  | "watch"
  | "github"
  | "experiment"
  | "library"
  | "save"
  | "play"
  | "help"
  | "editor"
  | "review"
  | "reset"
  | "repair"
  | "source"
  | "none";
type Config = { id: string; model: string; configured: boolean };

// Draw only the selected evidence. During replay, chosen stops at the playhead.
function ReplayMarks({
  timed,
  chosen,
}: {
  timed: Evidence[];
  chosen: Evidence[];
}) {
  const selected = new Set(chosen.map((e) => e.id));
  const marks = ["", ""];
  timed.forEach((e, i) => {
    if (!selected.has(e.id)) return;
    const x =
      timed.length === 1 ? 500 : Math.round((1000 * i) / (timed.length - 1));
    const flagged = issue(e);
    marks[Number(flagged)] += `M${x} 15v-${flagged ? 14 : 6}`;
  });
  return (
    <svg viewBox="0 0 1000 16" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={marks[0]}
        vectorEffect="non-scaling-stroke"
        stroke="currentColor"
      />
      <path
        d={marks[1]}
        vectorEffect="non-scaling-stroke"
        stroke="var(--accent)"
      />
    </svg>
  );
}

const wait = (n: number) => new Promise((ok) => setTimeout(ok, n));
const stages: Record<string, string> = {
  preparing: "Preparing frozen snapshot",
  "awaiting provider": "Awaiting Gemma 4",
  verifying: "Validating citations",
};
function Progress({ count, phase }: { count: number; phase: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="progress">
      <small>
        <i className="pulse" /> Gemma 4 · {seconds}s elapsed
      </small>
      <p role="status">
        {seconds < 30 || phase !== "awaiting provider"
          ? (stages[phase] ?? "Waiting for analysis") +
            " · " +
            count +
            " records."
          : "Still waiting for Google. You can inspect sources without interrupting analysis."}
      </p>
    </div>
  );
}
function App() {
  const [cfg, config] = useState<Config>();
  const [events, update] = useState<Evidence[]>([]);
  const [excluded, skip] = useState<string[]>([]);
  const [q, ask] = useState("");
  const [mode, show] = useState<Mode>("none");
  const [entries, storeEntries] = useState<Entry[]>([]);
  const [selection, capture] = useState<Archive>({ events: [] });
  const [draft, edit] = useState<Draft>({ source: "Logs" });
  const [error, fail] = useState("");
  const [batch, setBatch] = useState<Batch>(),
    [prior, before] = useState<Batch>();
  const [running, runStatus] = useState(false),
    [busy, loading] = useState(false);
  const [demo, demonstrating] = useState(false);
  const [phase, setPhase] = useState("preparing");
  const [pending, pendingId] = useState("");
  const [past, history] = useState<Report[]>([]),
    [which, view] = useState(0);
  const [cut, seek] = useState<number | null>(null),
    [playing, play] = useState(false);
  const [focus, inspect] = useState<Evidence>();
  const [home, setHome] = useState(true);
  const [drag, hover] = useState(false);
  const [frozen, freeze] = useState<Evidence[]>([]);
  const [omitted, omit] = useState<Evidence[]>([]);
  const [since, begin] = useState("");
  const [until, end] = useState("");
  const [evicted, reportLoss] = useState(0);
  const [paused, pause] = useState(false);
  const [includeUntimed, addUntimed] = useState(false);
  const [limit, more] = useState(150);
  const [connection, connected] = useState("Connecting");
  const [filter, filterBy] = useState("");
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const cursor = useRef(0),
    removalVersion = useRef(0),
    pollingVersion = useRef(0),
    live = useRef(""),
    reading = useRef<number | null>(null),
    hydrated = useRef(false),
    homeRef = useRef(true),
    stickyHome = useRef(false);
  const base = "/" + cfg?.id;
  const active = events.length > 0 || past.length > 0;
  const onHome = home || !active;
  homeRef.current = home;
  const { intro, skip: skipIntro, replay: replayIntro } = useIntro();
  function enterWorkspace() {
    stickyHome.current = false;
    setHome(false);
  }
  function goHome(e?: React.MouseEvent) {
    e?.preventDefault();
    hover(false);
    show("none");
    stickyHome.current = true;
    setHome(true);
    replayIntro();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    window.scrollTo({ top: 0 });
  }
  const ordered = events
    .slice()
    .sort((a, b) => (a.at ?? "Z").localeCompare(b.at ?? "Z") || a.seq - b.seq);
  const [frozenReplay, pin] = useState<Evidence[] | null>(null);
  const [speed, setSpeed] = useState(1);
  const timed = frozenReplay ?? ordered.filter((e) => e.at);
  function scrub(value: number) {
    if (cut === null) {
      pin(timed);
      addUntimed(false);
    }
    seek(value);
  }
  const inTime = (e: Evidence) =>
    e.at
      ? (!since || Date.parse(e.at) >= Date.parse(since + "Z")) &&
        (!until || Date.parse(e.at) <= Date.parse(until + "Z"))
      : includeUntimed || (!since && !until && cut === null);
  const visible = (
    cut === null
      ? ordered
      : [
          ...timed.slice(0, cut + 1),
          ...(includeUntimed ? ordered.filter((e) => !e.at) : []),
        ]
  ).filter(inTime);
  const off = new Set(excluded);
  const selected = visible.filter((e) => !off.has(e.id));
  const observed = new Set(timeline(selected).map((e) => e.event.id));
  const watching = observed.size > 0;
  const dependsOnMissing = (e: Evidence) =>
    !!decode(e)?.refs.length && !observed.has(e.id);
  const chosen = selected.filter((e) => !dependsOnMissing(e));
  const shown = visible
    .filter((e) => !dependsOnMissing(e) || off.has(e.id))
    .filter((e) =>
      [e.source, e.text, e.req]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
    );
  const job = past[which];
  const prompt = mask(q.trim()) || "Why did this attempt fail?";
  const windowed = planWindow(chosen, prompt);
  const selectionIds = new Set(windowed.rows.map((e) => e.id));
  const stale =
    job &&
    (job.snapshot.length !== selectionIds.size ||
      job.snapshot.some((x) => !selectionIds.has(x.id)));
  async function refresh() {
    storeEntries(await listSaved());
  }
  function library(save = false) {
    play(false);
    capture({
      events: chosen,
      report:
        !stale && !windowed.omitted.length && cut === null ? job : undefined,
    });
    show(save ? "save" : "library");
    refresh().catch(() =>
      fail("History unavailable. Allow browser storage for this site."),
    );
  }
  const matches = match(entries, chosen);
  async function start() {
    try {
      const saved = sessionStorage.getItem("case");
      const data = saved
        ? await api("/" + saved).catch(() => api("", {}))
        : await api("", {});
      sessionStorage.setItem("case", data.id);
      history(data.reports || []);
      live.current = "/" + data.id;
      cursor.current = 0;
      config(data);
      fail("");
    } catch (e) {
      fail(String(e));
    }
  }
  async function read(path: string, afterWrite = false): Promise<void> {
    if (!path || live.current !== path) return;
    // A poll started before a write may still be returning a partial batch.
    if (afterWrite) pollingVersion.current++;
    const version = pollingVersion.current;
    if (reading.current === version) return;
    reading.current = version;
    try {
      const data = await api(path + "/events?after=" + cursor.current);
      if (live.current !== path || pollingVersion.current !== version) return;
      if (
        (data.removed ?? 0) !== removalVersion.current &&
        cursor.current !== 0
      ) {
        cursor.current = 0;
        return read(path, true);
      }
      removalVersion.current = data.removed ?? 0;
      connected("Connected");
      reportLoss(data.evicted || 0);
      const grew = data.cursor > cursor.current;
      if (grew) {
        const replace = cursor.current === 0;
        cursor.current = data.cursor;
        update((old) => [
          ...(replace ? [] : old).filter(
            (e) => e.seq >= (data.floors?.[e.source] ?? data.first),
          ),
          ...data.events,
        ]);
        if (!running && data.batch)
          setBatch((current) => current ?? data.batch);
      }
      if (!hydrated.current) hydrated.current = true;
      else if (grew && homeRef.current && !stickyHome.current)
        enterWorkspace();
    } catch (e) {
      if (live.current !== path || pollingVersion.current !== version) return;
      connected("Disconnected");
      if (String(e).includes("Case expired")) {
        live.current = "";
        config(undefined);
      }
      fail(String(e));
    } finally {
      if (reading.current === version) reading.current = null;
    }
  }
  useEffect(() => {
    start();
    refresh().catch(() => {});
  }, []);
  useEffect(() => {
    if (!cfg || paused || cut !== null) return;
    read(base);
    const t = setInterval(
      () => {
        if (!document.hidden) read(base);
      },
      running ? 90 : 1400,
    );
    return () => {
      pollingVersion.current++;
      clearInterval(t);
    };
  }, [cfg, running, paused, cut !== null]);
  useEffect(() => {
    if (mode === "none") dialog.current?.close();
    else {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    }
  }, [mode]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      if (cut !== null && cut >= timed.length - 1) {
        play(false);
        return;
      }
      seek((cut ?? -1) + 1);
    }, 650 / speed);
    return () => clearInterval(timer);
  }, [playing, cut, timed.length, speed]);
  function resetReplay() {
    play(false);
    seek(null);
    pin(null);
    addUntimed(false);
  }
  function openDraft(d: Draft) {
    edit(d);
    show("editor");
  }
  async function file(f?: File) {
    if (!f) return;
    try {
      if (f.size > 3145728)
        throw Error(
          "File too large. Use images up to 3 MB or text up to 1 MiB.",
        );
      if (["image/png", "image/jpeg"].includes(f.type)) {
        const reader = new FileReader();
        reader.onload = () =>
          openDraft({ image: String(reader.result), source: "Screen" });
        reader.onerror = () => fail("Could not read image");
        reader.readAsDataURL(f);
      } else {
        if (f.size > 1048576) throw Error("Text exceeds 1 MiB");
        const text = await f.text();
        if (text.includes(String.fromCharCode(0)))
          throw Error("Use plain text, PNG or JPEG");
        openDraft({
          text,
          source: "Import",
          file: true,
          kind: /\.diff$/i.test(f.name) ? "diff" : "log",
        });
      }
    } catch (e) {
      fail(String(e));
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        mode !== "none" ||
        !cfg ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (e.key === "p") show("play");
      if (e.key === "i") input.current?.click();
      if (e.key === "?") show("help");
    }
    function paste(e: ClipboardEvent) {
      if (mode === "none" && e.clipboardData?.files[0])
        file(e.clipboardData.files[0]);
    }
    window.addEventListener("keydown", keys);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("paste", paste);
    };
  }, [mode, cfg]);
  async function add(d: Draft) {
    await api(base + "/assets", d);
    enterWorkspace();
    edit({ source: "Logs" });
    resetReplay();
    pause(false);
    begin("");
    end("");
    show("none");
    fail("");
    await read(base, true);
  }
  async function runDemo() {
    if (!cfg || running || demo) return;
    demonstrating(true);
    fail("");
    try {
      await simulate(async (text) => {
        await api(base + "/events", {
          source: stream,
          text,
          kind: "note",
          delivery_id: crypto.randomUUID(),
        });
        await read(base, true);
        enterWorkspace();
      });
    } catch (e) {
      fail(String(e));
    } finally {
      demonstrating(false);
    }
  }
  async function run(action: string) {
    runStatus(true);
    fail("");
    resetReplay();
    pause(false);
    begin("");
    end("");
    try {
      before(batch);
      const b = await api(base + "/sandbox", {
        action,
        confirm: action === "repair",
      });
      await read(base, true);
      setBatch(b);
      enterWorkspace();
      show("play");
    } catch (e) {
      fail(String(e));
    } finally {
      runStatus(false);
    }
  }
  async function analyze() {
    loading(true);
    setPhase("preparing");
    show("none");
    fail("");
    try {
      const { id } = await api(base + "/investigations", {
        ids: frozen.map((e) => e.id),
        cutoff:
          cut !== null
            ? timed[cut]?.at
            : until
              ? new Date(until + "Z").toISOString()
              : null,
        include_untimed: includeUntimed,
        excluded_ids: visible.filter((e) => off.has(e.id)).map((e) => e.id),
        omitted: omitted.length,
        question: prompt,
        model: cfg?.model,
      });
      pendingId(id);
      for (let i = 0; i < 255; i++) {
        await wait(650);
        const report = await api(base + "/investigations/" + id);
        if (report.phase) setPhase(report.phase);
        if (report.phase === "failed") throw Error(report.error);
        if (report.phase === "complete") {
          history((old) => [report, ...old].slice(0, 5));
          view(0);
          return;
        }
      }
      throw Error("Investigation timed out");
    } catch (e) {
      fail(String(e));
    } finally {
      loading(false);
      pendingId("");
      setPhase("preparing");
    }
  }
  function toggle(ids: string[]) {
    const toggled = new Set(ids);
    const allOff = ids.every((id) => off.has(id));
    skip((old) =>
      allOff
        ? old.filter((id) => !toggled.has(id))
        : [...new Set([...old, ...ids])],
    );
  }
  async function reset() {
    sessionStorage.removeItem("case");
    try {
      await api(base, undefined, "DELETE");
    } catch {}
    live.current = "";
    config(undefined);
    update([]);
    history([]);
    capture({ events: [] });
    skip([]);
    setBatch(undefined);
    before(undefined);
    view(0);
    inspect(undefined);
    freeze([]);
    omit([]);
    begin("");
    end("");
    pause(false);
    reportLoss(0);
    addUntimed(false);
    more(150);
    edit({ source: "Logs" });
    ask("");
    filterBy("");
    resetReplay();
    show("none");
    await start();
  }
  const notice = error && (
    <div className="err" role="alert">
      {error}
      <button onClick={() => fail("")}>
        <X />
      </button>
    </div>
  );
  const playButton = (
    <button
      className="primary"
      disabled={!cfg || demo}
      onClick={() => show("play")}
    >
      Open playground <ArrowUpRight />
    </button>
  );
  return (
    <main
      className={onHome ? (intro ? "arriving" : "") : "active"}
      onDragOver={(e) => {
        e.preventDefault();
        hover(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) hover(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        hover(false);
        if (cfg && mode === "none") file(e.dataTransfer.files[0]);
      }}
    >
      <input
        hidden
        ref={input}
        type="file"
        accept=".log,.txt,.md,.diff,.json,.jsonl,.csv,.yaml,.yml,.png,.jpg,.jpeg"
        onChange={(e) => {
          file(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {intro && <Intro skip={skipIntro} />}
      <header>
        <a
          className="brand"
          href="#top"
          title="Back to home"
          onClick={goHome}
        >
          <img src="/twine.svg" alt="" />
          twine
        </a>
        <nav>
          <button
            disabled={!cfg}
            onClick={() => {
              enterWorkspace();
              show("watch");
            }}
          >
            Watcher
          </button>
          <button disabled={!cfg} onClick={() => input.current?.click()}>
            Import <kbd>I</kbd>
          </button>
          <button disabled={!cfg} onClick={() => show("github")}>
            GitHub
          </button>
          <button disabled={!cfg || demo} onClick={() => show("play")}>
            Playground <kbd>P</kbd>
          </button>
          <button onClick={() => show("help")}>
            Guide <kbd>?</kbd>
          </button>
          <button onClick={() => library()}>History ({entries.length})</button>
        </nav>
        <div className="end">
          {active && (
            <button
              disabled={running || busy || demo}
              onClick={() => show("reset")}
            >
              <Plus /> New case
            </button>
          )}
          <div className="model">
            <i className={cfg?.configured ? "lit" : ""} />{" "}
            {cfg?.configured ? (
              <select
                disabled={busy}
                aria-label="Gemma 4 model"
                value={cfg.model}
                onChange={(e) => config({ ...cfg, model: e.target.value })}
              >
                <option value="gemma-4-26b-a4b-it">Gemma 4 / 26B</option>
                <option value="gemma-4-31b-it">Gemma 4 / 31B</option>
              </select>
            ) : cfg ? (
              "Key missing"
            ) : (
              "Connecting"
            )}
          </div>
        </div>
      </header>
      {mode === "none" && notice}
      {!cfg && error && (
        <button className="primary" onClick={reset}>
          Reconnect with a fresh case
        </button>
      )}
      {onHome ? (
        <section className="hero watcher-hero">
          <span className="cross a">+</span>
          <span className="cross b">+</span>
          <span className="cross c">+</span>
          <span className="cross d">+</span>
          <div className="intro">
            <small>
              <Radio /> Multi-agent debugging
            </small>
            <h1 aria-label="Two agents. One timeline.">
              <span className="headline-line">
                <span>Two agents.</span>
              </span>
              <span className="headline-line">
                <span>
                  One timeline<span>.</span>
                </span>
              </span>
            </h1>
            <p>
              See what your coding agents changed, where their edits conflict
              and which tests broke.
            </p>
            <div className="hero-actions">
              <button
                className="primary"
                disabled={!cfg || demo || running}
                onClick={runDemo}
              >
                <Play /> Run two-agent demo
              </button>
              <button
                className="import-link"
                disabled={!cfg}
                onClick={() => {
                  enterWorkspace();
                  show("watch");
                }}
              >
                Watch a workspace <ArrowUpRight />
              </button>
            </div>
            <div className="secondary-actions">
              {active && (
                <button onClick={enterWorkspace}>
                  <ArrowUpRight /> Resume current case
                </button>
              )}
              <button onClick={replayIntro}>
                <RotateCcw /> Replay intro
              </button>
              {playButton}
              <button disabled={!cfg} onClick={() => input.current?.click()}>
                Import evidence <ArrowUpRight />
              </button>
            </div>
          </div>
          <Knot covered={intro} />
        </section>
      ) : (
        <>
          <section className="title">
            <div>
              <h1>
                {watching ? "Agent timeline" : "Investigation"}
                <span>.</span>
              </h1>
              <small className="case-state">
                <i
                  className={
                    cut === null && !paused && connection === "Connected"
                      ? "online"
                      : ""
                  }
                />
                {cut === null ? (paused ? "Paused" : "Live") : "Replay"} ·{" "}
                {connection} · Case {cfg?.id.slice(0, 6)}
              </small>
            </div>
            <div className="stage-actions">
              {demo ? (
                <small role="status">Running demo…</small>
              ) : (
                cut === null && (
                  <button onClick={() => pause(!paused)}>
                    {paused ? <Play /> : <Pause />}
                    {paused ? "Resume live" : "Pause live"}
                  </button>
                )
              )}
              {batch?.settings && cut === null && (
                <button disabled={running} onClick={() => show("experiment")}>
                  <FlaskConical /> What if?
                </button>
              )}
              <button
                disabled={!chosen.length || demo}
                onClick={() => library(true)}
              >
                <Bookmark /> Save case
              </button>
              {matches.length > 0 && (
                <button onClick={() => library()}>
                  Incident DNA · {matches.length} similar
                </button>
              )}
              {playButton}
            </div>
          </section>
          {watching && (
            <ActivityFeed
              events={chosen}
              replay={cut !== null}
              open={(e) => {
                play(false);
                inspect(e);
                show("source");
              }}
            />
          )}
          {(!watching ||
            chosen.some((e) => e.source !== stream) ||
            (job && !stale && cut === null)) && (
            <Trace
              key={cut === null && !stale ? job?.id || "local" : "local"}
              events={chosen}
              report={cut === null && !stale ? job : undefined}
              replay={cut !== null}
              open={(e) => {
                play(false);
                inspect(e);
                show("source");
              }}
            />
          )}
          {timed.length > 0 && (
            <div className="playhead">
              <small>
                Replay / {cut === null ? timed.length : cut + 1} of{" "}
                {timed.length}
              </small>
              <div className="timeline">
                <button
                  disabled={demo}
                  aria-label={playing ? "Pause replay" : "Play replay"}
                  onClick={() => {
                    if (!playing && (cut === null || cut === timed.length - 1))
                      scrub(0);
                    play(!playing);
                  }}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                <div className="track">
                  <ReplayMarks timed={timed} chosen={chosen} />
                  <input
                    type="range"
                    disabled={demo}
                    aria-label="Replay events"
                    aria-valuetext={`Event ${(cut ?? timed.length - 1) + 1} of ${timed.length}`}
                    min={0}
                    max={timed.length - 1}
                    value={cut ?? timed.length - 1}
                    onChange={(e) => {
                      play(false);
                      scrub(+e.target.value);
                    }}
                  />
                </div>
                <small>
                  {cut === null
                    ? paused
                      ? "Paused"
                      : "Live"
                    : timed[cut]?.at?.slice(11, 23)}
                </small>
                <button title="Return to live events" onClick={resetReplay}>
                  <RotateCcw />
                </button>
              </div>
              {cut !== null && (
                <p className="note">
                  Replay · UTC · untimed uploads{" "}
                  {includeUntimed ? "included" : "hidden"}
                </p>
              )}

              <select
                aria-label="Replay speed"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[0.5, 1, 2, 4].map((x) => (
                  <option value={x} key={x}>
                    {x}×
                  </option>
                ))}
              </select>
            </div>
          )}
        </>
      )}
      <section className="workspace">
        <div className="side">
          <div className="sectionTitle">
            <small>
              <span className="step-index">/ 01</span> Evidence{" "}
              {active &&
                "(" +
                  chosen.length +
                  "/" +
                  (cut === null ? events.length : visible.length) +
                  ")"}
            </small>
            <button
              disabled={!cfg}
              onClick={() => openDraft({ source: "Logs" })}
            >
              <FileText /> Paste logs
            </button>
          </div>
          <button
            disabled={!cfg}
            onClick={() => input.current?.click()}
            className={"drop " + (drag ? "drag" : "")}
          >
            <Paperclip />
            <strong>
              {drag
                ? "Drop to preview"
                : active
                  ? "Add evidence"
                  : "Drop evidence or browse"}
            </strong>
            <small>Logs, diffs, JSON, PNG, JPG</small>
          </button>
          {active && (
            <>
              {evicted > 0 && (
                <p role="alert">
                  {evicted} older events evicted from the live buffer.
                </p>
              )}
              <details open={!!since || !!until || cut !== null}>
                <summary>Time range · UTC</summary>
                <label>
                  From{" "}
                  <input
                    type="datetime-local"
                    step="0.001"
                    value={since}
                    onChange={(e) => begin(e.target.value)}
                  />
                </label>
                <label>
                  Through{" "}
                  <input
                    type="datetime-local"
                    step="0.001"
                    value={until}
                    onChange={(e) => end(e.target.value)}
                  />
                </label>
                {(since || until || cut !== null) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={includeUntimed}
                      onChange={(e) => addUntimed(e.target.checked)}
                    />{" "}
                    Include untimed records
                  </label>
                )}
                <button
                  onClick={() => {
                    begin("");
                    end("");
                    addUntimed(false);
                  }}
                >
                  Clear range
                </button>
              </details>
              <div className="sources">
                {[...new Set(visible.map((e) => e.source))].map((source) => {
                  const ids = visible
                    .filter((e) => e.source === source)
                    .map((e) => e.id);
                  return (
                    <button
                      key={source}
                      className={ids.every((id) => off.has(id)) ? "off" : ""}
                      onClick={() => toggle(ids)}
                    >
                      {source} {ids.length}
                    </button>
                  );
                })}
              </div>
              <input
                placeholder="Filter by request, source or text"
                aria-label="Filter evidence"
                value={filter}
                onChange={(e) => filterBy(e.target.value)}
              />
              <div className="records">
                {shown.slice(0, limit).map((e) => (
                  <div
                    key={e.id}
                    className={"record " + (off.has(e.id) ? "off" : "")}
                  >
                    <input
                      type="checkbox"
                      aria-label={"Include " + e.source + " " + e.seq}
                      checked={!off.has(e.id)}
                      onChange={() => toggle([e.id])}
                    />
                    <button
                      onClick={() => {
                        inspect(e);
                        show("source");
                      }}
                    >
                      <small>
                        #{e.seq} / {e.source} ·{" "}
                        {e.at?.slice(11, 23) ?? "Untimed"} {e.req}
                        {e.warning ? " · Parse warning" : ""}{" "}
                        {e.redaction_count ? " · Masked" : ""}
                      </small>
                      {e.image ? (
                        <img
                          src={"data:image/png;base64," + e.image}
                          alt="Evidence"
                        />
                      ) : (
                        e.text
                      )}
                    </button>
                  </div>
                ))}
              </div>
              {shown.length > limit && (
                <button onClick={() => more(limit + 150)}>
                  Show more records
                </button>
              )}
              <small>
                {Math.min(shown.length, limit)} of {shown.length} shown · Filter
                does not change selection
              </small>
            </>
          )}
        </div>
        <div className="side">
          <div className="sectionTitle">
            <small>
              <span className="step-index">/ 02</span>{" "}
              {active ? "Analysis" : "Investigation"}
            </small>
            <small>
              <ShieldCheck /> Secret shield
            </small>
          </div>
          <div className="ask">
            <textarea
              aria-label="Question"
              maxLength={800}
              rows={2}
              placeholder={
                watching
                  ? "Which change could explain this failure?"
                  : "Why did this request fail?"
              }
              value={q}
              onChange={(e) => ask(e.target.value)}
              onBlur={() => ask(mask(q))}
            />
            <div className="row">
              <button
                title="Attach evidence"
                disabled={!cfg}
                onClick={() => input.current?.click()}
              >
                <Plus /> Attach
              </button>
              <button
                className="primary"
                disabled={!chosen.length || busy || !cfg?.configured}
                onClick={() => {
                  play(false);
                  freeze(windowed.rows);
                  omit(windowed.omitted);
                  show("review");
                }}
              >
                {busy
                  ? "Analyzing…"
                  : cut !== null
                    ? "Analyze up to here"
                    : job
                      ? "Reassess"
                      : "Analyze"}{" "}
                <ArrowUp />
              </button>
            </div>
          </div>
          {!job && !busy && (
            <p className="note">
              {chosen.length
                ? "Review the selected evidence before sending it to Google."
                : "Add evidence to start an investigation."}
            </p>
          )}
          {busy && (
            <div className="row">
              <Progress count={frozen.length} phase={phase} />
              <button
                disabled={!pending}
                onClick={() =>
                  api(
                    base + "/investigations/" + pending,
                    undefined,
                    "DELETE",
                  ).catch((e) => fail(String(e)))
                }
              >
                Stop <X />
              </button>
            </div>
          )}
          {past.length > 0 && (
            <>
              <div className="sources">
                {past.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => view(i)}
                    className={which === i ? "selected" : ""}
                  >
                    Snapshot {past.length - i}
                  </button>
                ))}
              </div>
              {cut !== null &&
              job.snapshot.some((e) => !visible.some((v) => v.id === e.id)) ? (
                <p>
                  Return to live to see this assessment. It includes evidence
                  outside the replay.
                </p>
              ) : (
                <>
                  {(stale || busy || error) && (
                    <p className="err">
                      {stale ? "Selection changed. " : ""}This report uses an
                      earlier snapshot.
                    </p>
                  )}
                  <Result
                    key={job.id}
                    job={job}
                    previous={cut === null ? past[which + 1] : undefined}
                    exclude={(e) => {
                      skip((old) => [...new Set([...old, e.id])]);
                      fail("");
                    }}
                  />
                </>
              )}
            </>
          )}
        </div>
      </section>
      <footer>
        <small>Twine / Incident intelligence</small>
        <small>Local workspace &nbsp;·&nbsp; {cfg?.id?.slice(0, 6)}</small>
      </footer>
      <dialog
        className={mode === "library" || mode === "experiment" ? "library" : ""}
        ref={dialog}
        onCancel={() => show("none")}
        onClick={(e) => {
          if (e.target === dialog.current) show("none");
        }}
      >
        <section>
          <button
            className="close"
            aria-label="Close dialog"
            onClick={() => show("none")}
          >
            <X />
          </button>
          {notice}
          {mode === "watch" && cfg && <WatchSetup id={cfg.id} />}
          {(mode === "library" || mode === "save") && (
            <Library
              items={entries}
              events={selection.events}
              report={selection.report}
              refresh={refresh}
              startSave={mode === "save"}
            />
          )}
          {mode === "editor" && <Editor draft={draft} submit={add} />}
          {mode === "github" && <Github base={base} review={openDraft} />}
          {mode === "experiment" && batch && (
            <Experiment base={base} batch={batch} />
          )}
          {mode === "play" && (
            <>
              <small>/ Playground · Local simulation</small>
              <h2>Checkout lab</h2>
              <p>
                Run six concurrent orders. Compare two sources of a 504 timeout
                or try an expired session.
              </p>
              <div className="actions">
                {[
                  ["baseline", "Healthy batch"],
                  ["pool", "Pool contention"],
                  ["session", "Expired session"],
                  ["inventory", "Slow inventory"],
                ].map(([key, label]) => (
                  <button disabled={running} key={key} onClick={() => run(key)}>
                    {label} <ArrowUpRight />
                  </button>
                ))}
              </div>
              {running && <p>Running checkout…</p>}
              {batch && !running && (
                <>
                  <div className="stats">
                    {prior && (
                      <p>
                        Previous · {prior.success}/6 placed · {prior.timeouts}{" "}
                        timeouts
                      </p>
                    )}
                    <h3>
                      {batch.success}/6 placed · {batch.timeouts} timeouts
                    </h3>
                    <small>Last batch / {batch.duration} ms</small>
                  </div>
                  {batch.failures.length > 0 && (
                    <>
                      <p>
                        Pick a simulated customer screen to investigate. The
                        extra 401 in a pool run is a separate request.
                      </p>
                      {batch.failures.map((f) => (
                        <button
                          className="receipt"
                          key={f.ref}
                          onClick={async () =>
                            openDraft({
                              source: "Screen",
                              image: await screenshot(f.ref, f.code),
                            })
                          }
                        >
                          <ScanLine /> {f.code} / {f.ref}{" "}
                          <span>Add screen ↗</span>
                        </button>
                      ))}
                    </>
                  )}
                  <div className="actions">
                    <button disabled={running} onClick={() => run("retry")}>
                      Retry batch
                    </button>
                    {batch.failures.length > 0 && (
                      <button disabled={running} onClick={() => show("repair")}>
                        Repair sandbox
                      </button>
                    )}
                    <button className="primary" onClick={() => show("none")}>
                      Inspect logs <ArrowUpRight />
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          {mode === "repair" && (
            <>
              <h2>Restore baseline?</h2>
              <p>
                Restore inventory timing, reset the local pool to eight slots,
                refresh the test session and repeat six orders. No generated
                commands will run.
              </p>
              <button
                className="primary"
                disabled={running}
                onClick={() => run("repair")}
              >
                Confirm and retry
              </button>
            </>
          )}
          {mode === "source" && focus && (
            <>
              <small>Evidence #{focus.seq}</small>
              <Excerpt e={focus} />
              <button
                onClick={() => {
                  toggle([focus.id]);
                  show("none");
                }}
              >
                {excluded.includes(focus.id) ? "Include" : "Exclude"}
              </button>
              {focus.image && (
                <button
                  onClick={async () => {
                    await api(
                      base + "/events/" + focus.id,
                      undefined,
                      "DELETE",
                    );
                    update((old) => old.filter((e) => e.id !== focus.id));
                    show("none");
                  }}
                >
                  <Trash2 /> Remove from live case
                </button>
              )}
            </>
          )}
          {mode === "reset" && (
            <>
              <h2>Start a new case?</h2>
              <p>
                This deletes the current evidence and assessments from the local
                workspace.
              </p>
              <button className="primary" onClick={reset}>
                Delete and start fresh
              </button>
            </>
          )}
          {mode === "review" && (
            <>
              <small>
                <ShieldCheck /> Outgoing preview
              </small>
              <h2>Review {frozen.length} sources &amp; events</h2>
              {omitted.length > 0 && (
                <details open>
                  <summary>
                    {omitted.length} records omitted to fit the 36 KB budget
                  </summary>
                  <p>
                    Priority goes to images, request IDs in your question,
                    changes, errors and healthy samples. Narrow the range to
                    adjust the selection.
                  </p>
                  <div className="review">
                    {[...new Set(omitted.map((e) => e.source))].map((s) => (
                      <p key={s}>
                        {s} · {omitted.filter((e) => e.source === s).length}{" "}
                        omitted
                      </p>
                    ))}
                  </div>
                </details>
              )}
              <p>{prompt}</p>
              <div className="review">
                {frozen.map((e) => (
                  <Excerpt key={e.id} e={e} />
                ))}
              </div>
              <p>
                Only this selection and question go to Google for analysis.
                Check for private data before sending.
              </p>
              <button className="primary" disabled={busy} onClick={analyze}>
                Send to Gemma 4 <ArrowUpRight />
              </button>
            </>
          )}
          {mode === "help" && (
            <>
              <small>Twine / Field guide</small>
              <h2>Follow the evidence.</h2>
              <p>
                Press P to run a checkout fault. Add a customer screen, or use I
                to import your own files one at a time. Paste screenshots
                directly into the workspace.
              </p>
              <p>
                Check the outgoing preview, then analyze. Select a citation to
                inspect its source. Exclude the deployment and reassess to test
                whether the explanation still holds.
              </p>
              <p>
                Drag the timeline to replay dated events. Reset to include
                untimed files. Return to the playground to repair and measure
                recovery.
              </p>
              <p>
                Use synthetic data. Masking can miss secrets. The last five
                reports stay in local memory until case deletion, expiry or
                restart. Exported reports include the selected evidence.
              </p>
              <small>{cfg?.model} / Google API</small>
            </>
          )}
        </section>
      </dialog>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
