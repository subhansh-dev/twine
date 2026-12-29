import { useState } from "react";
import { api, type Batch, type Evidence } from "./api";
import { Trace } from "./Trace";
import { Excerpt } from "./Report";
type Setting = keyof Batch["settings"];
type Trial = { batch: Batch; events: Evidence[] };
const controls = {
  pool: {
    name: "Connection pool",
    unit: "slots",
    min: 1,
    max: 16,
    normal: 8,
    fault: 2,
  },
  inventory: {
    name: "Inventory delay",
    unit: "ms",
    min: 0,
    max: 1000,
    normal: 12,
    fault: 320,
  },
  expired: { name: "Session", unit: "", min: 0, max: 1, normal: 0, fault: 1 },
};
function describe(key: Setting, n: number) {
  return key === "expired"
    ? n
      ? "Expired"
      : "Valid"
    : n + " " + controls[key].unit;
}
export function Experiment({ base, batch }: { base: string; batch: Batch }) {
  const initial = batch.settings.expired
    ? "expired"
    : batch.settings.inventory > 150
      ? "inventory"
      : "pool";
  const [key, choose] = useState<Setting>(initial);
  function suggestion(k: Setting) {
    return batch.settings[k] === controls[k].normal
      ? controls[k].fault
      : controls[k].normal;
  }
  const [value, set] = useState(String(suggestion(initial)));
  const [result, show] = useState<{ control: Trial; variant: Trial }>();
  const [selected, pick] = useState<"control" | "variant">("variant");
  const [active, inspect] = useState<Evidence>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const setting = controls[key];
  function clear() {
    show(undefined);
    inspect(undefined);
    fail("");
  }
  async function compare() {
    clear();
    wait(true);
    try {
      show(
        await api(base + "/experiment", { setting: key, value: Number(value) }),
      );
      pick("variant");
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  const diff = result
    ? result.variant.batch.success - result.control.batch.success
    : 0;
  return (
    <>
      <small>Checkout lab / What if</small>
      <h2>Change one setting.</h2>
      <p>
        Rerun six orders twice in isolation. Only the chosen setting changes.
        Neither run touches your evidence or sends data to Google.
      </p>
      <div className="actions">
        {(Object.keys(controls) as Setting[]).map((k) => (
          <button
            disabled={busy}
            key={k}
            aria-pressed={key === k}
            onClick={() => {
              choose(k);
              set(String(suggestion(k)));
              clear();
            }}
          >
            {controls[k].name}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          compare();
        }}
      >
        <div className="trial-form">
          <div>
            <small>Current</small>
            {describe(key, batch.settings[key])}
          </div>
          <label>
            Test value{" "}
            {key === "expired" ? (
              <select
                disabled={busy}
                value={value}
                onChange={(e) => {
                  clear();
                  set(e.target.value);
                }}
              >
                <option value="0">Valid</option>
                <option value="1">Expired</option>
              </select>
            ) : (
              <input
                type="number"
                min={setting.min}
                max={setting.max}
                step={1}
                required
                disabled={busy}
                value={value}
                onChange={(e) => {
                  clear();
                  set(e.target.value);
                }}
              />
            )}
          </label>
          <button
            className="primary"
            disabled={busy || !value || Number(value) === batch.settings[key]}
          >
            {busy ? "Measuring…" : "Compare runs"}
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <h3 role="status">
            {diff === 0
              ? "No change in successful orders"
              : Math.abs(diff) +
                (diff > 0 ? " more" : " fewer") +
                " successful " +
                (Math.abs(diff) === 1 ? "order" : "orders")}
          </h3>
          <p className="note">
            Measured in the sandbox. The unrelated 401 is excluded. Choose a run
            to inspect its service map.
          </p>
          {(["control", "variant"] as const).map((side) => {
            const b = result[side].batch;
            return (
              <button
                key={side}
                className="trial-row"
                aria-pressed={selected === side}
                onClick={() => {
                  inspect(undefined);
                  pick(side);
                }}
              >
                <span>
                  {side === "control" ? "Control" : "Changed"} ·{" "}
                  {describe(key, b.settings[key])}
                </span>
                <span className="bars">
                  {Array.from({ length: 6 }, (_, i) => (
                    <i key={i} className={i < b.success ? "ok" : ""} />
                  ))}
                </span>
                <span>{b.success}/6 placed</span>
                <small>{b.duration} ms</small>
              </button>
            );
          })}
          <Trace
            key={selected}
            events={result[selected].events}
            replay={false}
            initialZoom={0.71}
            open={inspect}
          />
          {active && <Excerpt e={active} />}
        </>
      )}
    </>
  );
}
