/** Node 24. Local filesystem observer. Never runs commands from the watched tree. */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  Detector,
  agentName,
  encode,
  stream,
  timeline,
} from "./src/watcher.ts";

const supported =
  /\.(?:[cm]?[jt]sx?|py|rs|go|java|kt|swift|c|cc|cpp|h|hpp|cs|rb|php|vue|svelte|html|css|scss|sql|graphql|proto)$/i;
const skip =
  /^(?:\.|node_modules$|vendor$|dist$|out$|target$|cache$|build$|venv$|__pycache__$|coverage$|tmp$|secrets?$|credentials?$|private$)|(?:\.min\.|\.generated\.|\.bundle\.|^credentials\.|^secrets?\.|^id_rsa)/i;
const digest = (text) => createHash("sha256").update(text).digest("hex");
function fail(message) {
  throw new Error(message);
}
function inside(root, p) {
  const rel = path.relative(root, p);
  return (
    rel !== "" &&
    !rel.startsWith(".." + path.sep) &&
    rel !== ".." &&
    !path.isAbsolute(rel)
  );
}
function safeName(name) {
  return (
    name.length <= 180 &&
    !/[\u0000-\u001f\u007f\u0085\u2028\u2029\u202a-\u202e]|(?:ghp_|sk-|AIza|AQ\.|github_pat_)[\w-]{10,}|[a-f0-9]{32}/i.test(
      name,
    )
  );
}
function pair(s) {
  const n = s.indexOf("=");
  if (n < 1 || !s.slice(n + 1)) fail("Use Name=path.");
  return [s.slice(0, n), s.slice(n + 1)];
}
export function workspaces(agents, shared, logs) {
  if (shared && agents.length)
    fail("Use either --shared or separate --agent folders.");
  if (!shared && (agents.length < 1 || agents.length > 8))
    fail("Choose one to eight agent folders or a shared folder.");
  const roots = [];
  for (const [agent, dir] of shared
    ? [["Unattributed", shared]]
    : agents.map(pair)) {
    if (
      !agentName.test(agent) ||
      /^twine$/i.test(agent) ||
      (!shared && /^unattributed$/i.test(agent))
    )
      fail("Use a short, distinct agent label.");
    const root = fs.realpathSync(dir);
    if (!fs.statSync(root).isDirectory() || path.dirname(root) === root)
      fail("Choose a project folder, not a disk root.");
    if (
      roots.some(
        (r) =>
          r.agent.toLowerCase() === agent.toLowerCase() ||
          r.root === root ||
          inside(root, r.root) ||
          inside(r.root, root),
      )
    )
      fail(
        "Labels must be distinct and workspaces must not overlap. Use --shared for a single folder.",
      );
    roots.push({ root, agent, files: new Map(), logs: [] });
  }
  for (const [agent, file] of logs.map(pair)) {
    const ws = roots.find((x) => x.agent === agent);
    const parts = file.replaceAll("\\", "/").split("/");
    if (
      !ws ||
      !safeName(file) ||
      !file.endsWith(".log") ||
      parts.some((p) => !p || skip.test(p) || p.includes(":")) ||
      !inside(ws.root, path.resolve(ws.root, file))
    )
      fail("Use --log Name=relative/file.log inside a watched workspace.");
    if (ws.logs.length >= 4 || ws.logs.some((l) => l.path === parts.join("/")))
      fail("Choose up to four distinct logs per workspace.");
    ws.logs.push({
      path: parts.join("/"),
      offset: 0,
      partial: "",
      identity: null,
    });
  }
  return roots;
}
function checkedFile(root, rel) {
  const name = path.join(root, rel);
  const stat = fs.lstatSync(name, { bigint: true });
  if (!stat.isFile() || stat.nlink !== 1n || fs.realpathSync(name) !== name)
    fail("Skipping linked or nonregular file.");
  return { stat, name };
}
function scan(ws) {
  if (fs.realpathSync(ws.root) !== ws.root)
    fail("Workspace moved or replaced.");
  const next = new Map();
  let entries = 0,
    bytes = 0,
    skipped = 0;
  function walk(dir, depth) {
    if (depth > 24) fail("Select a shallower project folder.");
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (++entries > 30000)
        fail("More than 30,000 entries. Select a smaller source folder.");
      if (skip.test(f.name) || f.isSymbolicLink()) continue;
      const abs = path.join(dir, f.name);
      const rel = path.relative(ws.root, abs).split(path.sep).join("/");
      if (!safeName(rel)) {
        skipped++;
        continue;
      }
      if (f.isDirectory()) {
        if (fs.realpathSync(abs) === abs) walk(abs, depth + 1);
        continue;
      }
      if (!f.isFile() || !supported.test(f.name)) continue;
      const { stat, name } = checkedFile(ws.root, rel);
      if (stat.size > 262144n) {
        skipped++;
        continue;
      }
      bytes += Number(stat.size);
      if (bytes > 32 * 1024 * 1024 || next.size >= 5000)
        fail(
          "Workspace exceeds 32 MiB or 5,000 source files. Watch a smaller folder.",
        );
      const key = [stat.ino, stat.mtimeNs, stat.ctimeNs, stat.size].join("/");
      const saved = ws.files.get(rel);
      if (saved?.key === key) {
        next.set(rel, saved);
        continue;
      }
      const text = fs.readFileSync(name, "utf8");
      if (text.includes("\0")) {
        skipped++;
        continue;
      }
      const revision = digest(text);
      next.set(rel, { text, key, revision });
    }
  }
  walk(ws.root, 0);
  return { next, skipped };
}
function anchor(name, offset) {
  const fd = fs.openSync(name, "r");
  try {
    const buf = Buffer.alloc(Math.min(128, offset));
    fs.readSync(fd, buf, 0, buf.length, offset - buf.length);
    return digest(buf);
  } finally {
    fs.closeSync(fd);
  }
}
function tail(ws, log, d, initial) {
  let info;
  try {
    info = checkedFile(ws.root, log.path);
  } catch (e) {
    if (e.code === "ENOENT") {
      log.identity = null;
      log.offset = 0;
      log.partial = "";
      return;
    }
    throw e;
  }
  const { stat, name } = info;
  const identity = String(stat.ino) + "/" + stat.birthtimeNs;
  const size = Number(stat.size);
  if (
    !initial &&
    identity === log.identity &&
    size === log.offset &&
    stat.mtimeNs === log.mtime
  )
    return;
  // A test runner can truncate and rewrite a longer log between two polls.
  const reset =
    identity !== log.identity ||
    size < log.offset ||
    (log.offset > 0 && log.anchor !== anchor(name, log.offset));
  let offset = initial ? size : reset ? 0 : log.offset;
  if (reset) log.partial = "";
  if (size - offset > 65536) {
    d.emit(
      ws.agent,
      "gap",
      "Log burst exceeded 64 KiB. Older lines were skipped.",
    );
    offset = size - 65536;
    log.partial = "";
  }
  if (size > offset) {
    const fd = fs.openSync(name, "r");
    try {
      const buf = Buffer.alloc(size - offset);
      const count = fs.readSync(fd, buf, 0, buf.length, offset);
      const lines = (log.partial + buf.toString("utf8", 0, count)).split("\n");
      log.partial = lines.pop().slice(-2000);
      if (lines.length > 200)
        d.emit(
          ws.agent,
          "gap",
          "Only the latest 200 appended log lines were checked.",
        );
      for (const line of lines.slice(-200))
        d.log(ws.agent, log.path, line.slice(0, 2000));
      offset += count;
    } finally {
      fs.closeSync(fd);
    }
  }
  log.offset = offset;
  log.identity = identity;
  log.mtime = stat.mtimeNs;
  log.anchor = anchor(name, offset);
}
export function tick(roots, d, initial = false) {
  // Complete all source scans before correlating failures from this poll.
  const scans = roots.map(scan);
  scans.forEach(({ next, skipped }, i) => {
    const ws = roots[i];
    if (initial)
      d.emit(
        ws.agent,
        "start",
        "Watching " +
          next.size +
          (next.size === 1 ? " source file and " : " source files and ") +
          ws.logs.length +
          (ws.logs.length === 1 ? " log. " : " logs. ") +
          (ws.agent === "Unattributed"
            ? "Shared folder."
            : "Label supplied by workspace assignment."),
      );
    if (skipped && ws.skipped !== skipped)
      d.emit(
        ws.agent,
        "gap",
        skipped + " oversized, binary or unsafe paths skipped.",
      );
    ws.skipped = skipped;
    if (!initial) {
      for (const file of new Set([...ws.files.keys(), ...next.keys()])) {
        const before = ws.files.get(file),
          after = next.get(file);
        if (before?.revision !== after?.revision)
          d.edit(
            ws.agent,
            file,
            before?.text,
            after?.text,
            before?.revision ?? "absent",
            after?.revision ?? "absent",
          );
      }
    }
    ws.files = next;
  });
  for (const ws of roots) for (const log of ws.logs) tail(ws, log, d, initial);
}
async function main() {
  const multiple = { type: "string", multiple: true, default: [] };
  const { values: o } = parseArgs({
    options: {
      case: { type: "string" },
      port: { type: "string", default: "8740" },
      agent: multiple,
      shared: { type: "string" },
      log: multiple,
      why: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (o.help) {
    console.log(
      "node watch.mjs --case ID --agent Claude=../api --agent Codex=../web --log Codex=tests.log\nnode watch.mjs --case ID --shared ../repo --log Unattributed=tests.log\nnode watch.mjs --case ID --why",
    );
    return;
  }
  if (
    !/^[a-f0-9]{24}$/.test(o.case ?? "") ||
    !/^\d{1,5}$/.test(o.port) ||
    +o.port < 1 ||
    +o.port > 65535
  )
    fail("Use the full case ID and local port from Twine.");
  const url = "http://127.0.0.1:" + o.port + "/api/cases/" + o.case + "/events";
  async function request(body) {
    const r = await fetch(
      url + (body ? "" : o.why ? "" : "?after=2147483647"),
      {
        method: body ? "POST" : "GET",
        redirect: "error",
        headers: { "Content-Type": "application/json", "X-Twine": "1" },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      },
    );
    const data = await r.json();
    if (!r.ok) fail(data.detail ?? "Twine refused the events.");
    return data;
  }
  const first = await request();
  if (o.why) {
    const rows = timeline(first.events);
    const newest = rows.at(-1)?.row.run;
    const last = rows.findLast(
      (x) =>
        x.row.run === newest &&
        (x.row.action === "diagnosis" ||
          x.row.action === "conflict" ||
          x.row.action === "overlap"),
    );
    if (!last) {
      console.log("No findings in the latest watcher session.");
      return;
    }
    console.log("Latest recorded finding. Check for later edits and reruns.");
    for (const { event, row } of rows)
      if (
        row.run === last.row.run &&
        (last.row.refs.includes(row.index) || row.index >= last.row.index)
      )
        console.log(
          "#" + event.seq,
          event.text.replace(/[\x00-\x1f\x7f]/g, " "),
        );
    return;
  }
  const roots = workspaces(o.agent, o.shared, o.log);
  const d = new Detector("live-" + randomBytes(6).toString("hex"));
  let stopping = false;
  process.on("SIGINT", () => {
    stopping = true;
  });
  process.on("SIGTERM", () => {
    stopping = true;
  });
  let ping = Date.now();
  async function send() {
    while (d.rows.length) {
      const batch = d.rows.slice(0, 128);
      const body = {
        source: stream,
        kind: "note",
        delivery_id: d.run + "-" + batch[0].index,
        text: batch.map(encode).join("\n"),
      };
      for (let i = 0; ; i++) {
        try {
          await request(body);
          break;
        } catch (error) {
          if (
            i >= 2 ||
            !(error instanceof TypeError || error.name === "TimeoutError")
          )
            throw error;
          await sleep(500 * (i + 1));
        }
      }
      ping = Date.now();
      d.rows.splice(0, batch.length);
      for (const r of batch) console.log(encode(r));
    }
  }
  tick(roots, d, true);
  await send();
  console.log("Watching. Stop with Ctrl+C.");
  try {
    while (!stopping) {
      await sleep(1000);
      if (stopping) break;
      try {
        tick(roots, d);
      } catch (error) {
        if (
          error.code === "ENOENT" &&
          roots.every((r) => fs.existsSync(r.root))
        )
          continue;
        throw error;
      }
      await send();
      if (Date.now() - ping > 300000) {
        await request();
        ping = Date.now();
      }
    }
  } finally {
    d.emit(
      "Twine",
      "stop",
      "Watcher stopped. Existing observations remain in this case.",
    );
    await send();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error("Watcher stopped:", e.message);
    process.exitCode = 1;
  });
