import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Archive as Box,
  Trash2,
  Save,
} from "lucide-react";
import { mask, type Report, type Evidence } from "./api";
import { loadSaved, persist, match, type Entry, type Archive } from "./vault";
import Result, { Excerpt } from "./Report";
import { Trace } from "./Trace";
import { ActivityFeed } from "./AgentTimeline";
import { decode } from "./watcher";
import "./stage.css";
export default function Library({
  events,
  report,
  items,
  refresh,
  startSave,
}: {
  events: Evidence[];
  report?: Report;
  items: Entry[];
  refresh: () => Promise<void>;
  startSave: boolean;
}) {
  const [name, title] = useState("");
  const [filter, search] = useState("");
  const [saving, saveView] = useState(startSave);
  const [busy, loading] = useState(false);
  const [msg, notice] = useState("");
  const [item, show] = useState<Entry>();
  const [data, load] = useState<Archive>();
  const [focus, select] = useState<Evidence>();
  const [confirm, confirmRemove] = useState(false);
  const matches = match(items, events);
  const current = matches.find((m) => m.item.id === item?.id);
  async function execute(work: () => Promise<void>) {
    loading(true);
    notice("");
    try {
      await work();
    } catch (e) {
      notice(String(e));
    } finally {
      loading(false);
    }
  }
  function back() {
    show(undefined);
    load(undefined);
    confirmRemove(false);
    select(undefined);
    saveView(false);
    notice("");
  }
  async function open(entry: Entry) {
    await execute(async () => {
      const saved = await loadSaved(entry.id);
      if (!saved) throw Error("This snapshot was removed in another tab.");
      show(entry);
      load(saved);
    });
  }
  useEffect(() => {
    if (item || saving) document.querySelector("dialog[open]")?.scrollTo(0, 0);
  }, [item, saving]);
  return (
    <>
      <small>
        <Box /> Local history
      </small>
      {(saving || item) && (
        <button disabled={busy} onClick={back}>
          <ArrowLeft /> All saved cases
        </button>
      )}
      {msg && <p role="alert">{msg}</p>}
      {saving ? (
        <>
          <h2>Save selected evidence</h2>
          <p>
            {events.length} records · {events.filter((e) => e.image).length}{" "}
            images ·{" "}
            {report ? "Includes the selected Gemma report" : "Evidence only"}
          </p>
          <label>
            Case name
            <input
              autoFocus
              maxLength={80}
              placeholder="Checkout · pool contention"
              value={name}
              onChange={(e) => title(e.target.value)}
            />
          </label>
          <p>
            Stored in this browser profile until deleted or site data is
            cleared. Includes masked images and text. Anyone with access to this
            profile can read it. Check for sensitive data first.
          </p>
          <button
            className="primary"
            disabled={busy || !events.length || !name.trim()}
            onClick={() =>
              execute(async () => {
                const id = crypto.randomUUID();
                await persist(id, { events, report }, mask(name.trim()));
                await refresh();
                back();
                title("");
              })
            }
          >
            <Save /> Save locally
          </button>
        </>
      ) : item && data ? (
        <>
          <h2>{item.name}</h2>
          <small>
            Read-only · {new Date(item.saved).toLocaleString()} · {item.count}{" "}
            records
          </small>
          {current && (
            <details open>
              <summary>
                Incident DNA · {current.shared.length} shared signatures
              </summary>
              {current.shared.map((s) => (
                <code className="signature" key={s}>
                  {s}
                </code>
              ))}
            </details>
          )}
          <ActivityFeed events={data.events} replay={true} open={select} />
          {(data.report || data.events.some((e) => !decode(e))) && (
            <Trace
              events={data.events}
              report={data.report}
              replay={false}
              open={select}
            />
          )}
          {focus && <Excerpt e={focus} />}
          {data.report && <Result job={data.report} />}
          <details>
            <summary>Saved evidence ({data.events.length})</summary>
            <div className="review">
              {data.events.map((e) => (
                <Excerpt key={e.id} e={e} />
              ))}
            </div>
          </details>
          <div className="actions">
            <button
              disabled={busy}
              onClick={() =>
                confirm
                  ? execute(async () => {
                      await persist(item.id);
                      await refresh();
                      back();
                    })
                  : confirmRemove(true)
              }
            >
              <Trash2 />
              {confirm ? "Permanently delete" : "Delete snapshot"}
            </button>
            {confirm && (
              <button onClick={() => confirmRemove(false)}>Cancel</button>
            )}
          </div>
        </>
      ) : (
        <>
          <h2>Saved cases</h2>
          {events.length > 0 && (
            <button className="primary" onClick={() => saveView(true)}>
              Save selection <Save />
            </button>
          )}
          {matches.length > 0 && (
            <>
              <h3>Incident DNA</h3>
              <p>
                Shared error signatures across the current selection and each
                saved incident. Matching symptoms can have different causes.
              </p>
              {matches.slice(0, 4).map(({ item, shared, total }) => (
                <button
                  className="entry"
                  key={item.id}
                  onClick={() => open(item)}
                >
                  <span>
                    {item.name}
                    <small>
                      {shared.length} of {total} distinct signatures shared
                    </small>
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
            </>
          )}
          {items.length ? (
            <>
              <h3>All snapshots</h3>
              <input
                aria-label="Search history"
                placeholder="Search by name or diagnosis"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
              {items
                .filter((i) =>
                  (i.name + " " + i.summary)
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
                )
                .map((i) => (
                  <button className="entry" key={i.id} onClick={() => open(i)}>
                    <span>
                      {i.name}
                      <small>
                        {new Date(i.saved).toLocaleString()} · {i.count} records
                        · {i.summary ? "Report" : "Evidence"}
                      </small>
                    </span>
                    <ArrowUpRight />
                  </button>
                ))}
            </>
          ) : (
            <p>
              Save a selection to revisit it here and compare future failures.
              No evidence is archived automatically.
            </p>
          )}
        </>
      )}
    </>
  );
}
