import { planWindow } from "./src/window.ts";
import assert from "node:assert/strict";
const log = (id, text, req = "") => ({ id, text, req, source: "API" });
const events = [
  log(1, "important", "F9E123A"),
  log(2, "200 healthy"),
  log(3, "failed"),
  { ...log(4, "pool change"), source: "Deploy" },
  ...Array.from({ length: 1900 }, (_, i) => log(i + 5, "poll ok")),
  { ...log(1906, "Screenshot"), image: "masked" },
];
const plan = planWindow(events, "why F9E123A?");
assert.ok(plan.bytes <= 36000);
assert.equal(plan.rows.length + plan.omitted.length, events.length);
for (const id of [1, 2, 3, 4, 1906])
  assert.ok(plan.rows.find((e) => e.id === id));
assert.equal(
  planWindow(
    events.filter((e) => e.id !== 4),
    "",
  ).rows.some((e) => e.id === 4),
  false,
);
console.log("Window selection, omissions, exclusions and size passed");
