import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Detector, encode, timeline, stream } from "./src/watcher.ts";
import { tick, workspaces } from "./watch.mjs";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "twine-watcher-"));
try {
  const api = path.join(temp, "api"),
    web = path.join(temp, "web");
  fs.mkdirSync(api);
  fs.mkdirSync(web);
  const write = (root, file, data) =>
    fs.writeFileSync(path.join(root, file), data);
  const setup = () =>
    workspaces(["Claude=" + api, "Codex=" + web], null, ["Codex=test.log"]);
  assert.throws(
    () => workspaces(["A=" + api, "B=" + temp], null, []),
    /overlap/,
  );
  assert.throws(
    () => workspaces(["A=" + api], null, ["A=../web/test.log"]),
    /relative/,
  );
  const d = new Detector("live-0123456789ab");
  write(api, "session.py", 'return {"access_token": "do-not-upload"}');
  write(web, "page.ts", "export const user = null");
  write(web, "test.log", "ERROR never ingest prior history\n");
  const roots = setup();
  tick(roots, d, true);
  assert.deepEqual(
    d.rows.map((r) => r.action),
    ["start", "start"],
  );
  write(api, "session.py", 'return {"token": "do-not-upload"}');
  write(web, "page.ts", "export const user = data.access_token");
  write(web, ".env", "password=hidden");
  fs.mkdirSync(path.join(web, "node_modules"));
  write(web, "node_modules/cache.js", "do-not-upload");
  fs.appendFileSync(
    path.join(web, "test.log"),
    "KeyError: 'access_token' password=do-not-upload",
  );
  tick(roots, d);
  assert.deepEqual(
    d.rows.slice(2).map((r) => r.action),
    ["edit", "edit", "conflict"],
  );
  fs.appendFileSync(path.join(web, "test.log"), "\n");
  tick(roots, d);
  tick(roots, d);
  const rows = d.drain();
  assert.deepEqual(
    rows.slice(-2).map((r) => r.action),
    ["failed", "diagnosis"],
  );
  assert.deepEqual(rows.at(-1).refs, [3, 4, 6]);
  const events = rows.map((row) => ({ source: stream, text: encode(row) }));
  assert.doesNotMatch(
    JSON.stringify(events),
    /do-not-upload|hidden|cache.js|password/,
  );
  assert.equal(timeline(events).length, 7);
  assert.equal(timeline(events.filter((e, i) => i !== 2)).length, 4);
  assert.equal(timeline(events.slice(0, 4)).length, 4);
  write(api, "session.py", 'return {"access_token": "restored"}');
  write(web, "test.log", "KeyError: 'access_token'\n");
  tick(roots, d);
  assert.doesNotMatch(d.rows.at(-1).message, /Likely interface/);
  write(web, "test.log", "PASS\n");
  tick(roots, d);
  assert.equal(d.rows.at(-1).action, "passed");
  write(web, "test.log", "FAIL missing interface\n");
  tick(roots, d);
  assert.equal(d.rows.at(-1).action, "diagnosis");
  d.log("Codex", "tests.log", "1 passed, 0 failed, 0 errors in 500 ms");
  assert.equal(d.rows.at(-1).action, "passed");
  d.log("Codex", "tests.log", "1 failed, 0 errors");
  assert.equal(d.rows.at(-1).action, "diagnosis");
  write(api, "both.ts", "let a = 1");
  write(web, "both.ts", "let a = 2");
  tick(roots, d);
  assert.equal(d.rows.at(-1).action, "overlap");
  fs.unlinkSync(path.join(web, "both.ts"));
  tick(roots, d);
  assert.ok(d.rows.some((r) => r.message.includes("Deleted both.ts")));
  const shared = workspaces([], api, []);
  tick(shared, d, true);
  write(api, "new.js", "let x=1;");
  tick(shared, d);
  assert.equal(d.rows.at(-1).agent, "Unattributed");
  const other = new Detector("demo-0123456789ab");
  other.edit("Client", "app.js", "", "x.oldKey", "a", "b");
  other.edit("Api", "api.js", "{oldKey:1}", "{newKey:1}", "c", "d");
  assert.equal(other.rows.at(-1).action, "conflict");
  other.log("Api", "tests.log", "TypeError: another failure");
  assert.match(other.rows.at(-1).message, /No matching/);
  console.log(
    "Watcher filesystem, log tail, attribution, replay, conflicts and privacy passed",
  );
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
