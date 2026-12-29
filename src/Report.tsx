import { useState } from "react";
import { GitBranch, Download, Check, X } from "lucide-react";
import type { Report, Evidence } from "./api";
import { markdown } from "./markdown";

export function Excerpt({ e }: { e: Evidence }) {
  return (
    <div className="excerpt">
      <small>
        {e.source} / {e.at?.slice(11, 23) ?? "Untimed"} {e.at ? "UTC" : ""}
        {e.source_line ? " · Line " + e.source_line : ""}
        {e.redaction_count ? " · Masked " + e.redaction_count : ""}
      </small>
      {e.warning && <p role="alert">{e.warning}</p>}
      {e.image ? (
        <img
          alt="Sanitized screenshot"
          src={"data:image/png;base64," + e.image}
        />
      ) : (
        <code>
          {e.req} {e.text}
        </code>
      )}
    </div>
  );
}
export default function Result({
  job,
  previous,
  exclude,
}: {
  job: Report;
  previous?: Report;
  exclude?: (e: Evidence) => void;
}) {
  const [active, setActive] = useState<Evidence>();
  const r = job.result;
  function cites(ids: string[]) {
    return (
      <span className="cites">
        {ids.map((id) => {
          const e = job.snapshot.find((a) => a.id === id)!;
          return (
            <button key={id} onClick={() => setActive(e)}>
              <Check /> {e.source} · {e.seq}
            </button>
          );
        })}
      </span>
    );
  }
  function save(md = false) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([md ? markdown(job) : JSON.stringify(job, null, 2)], {
        type: md ? "text/markdown;charset=utf-8" : "application/json",
      }),
    );
    link.download = "twine-" + job.id + (md ? ".md" : ".json");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 500);
  }
  return (
    <article>
      <div className="row">
        <small>
          <GitBranch /> {r.status} · {job.model}
        </small>
        <div className="row">
          <button
            title="Save Markdown incident review without image bytes"
            onClick={() => save(true)}
          >
            <Download /> Report.md
          </button>
          <button
            title="Save report with sanitized evidence"
            onClick={() => save()}
          >
            JSON
          </button>
        </div>
      </div>
      <p className="question">{job.question}</p>
      <h2>{r.summary}</h2>
      <small>
        Support · {r.strength ?? r.status}
        {job.omitted ? " / " + job.omitted + " omitted" : ""}
      </small>
      {job.cutoff && <p>As of {job.cutoff}</p>}
      {!!r.against?.length && (
        <>
          <h3>Contrary evidence</h3>
          {cites(r.against)}
        </>
      )}
      {!!r.missing?.length && (
        <>
          <h3>Missing evidence</h3>
          <ul>
            {r.missing.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </>
      )}
      {r.warnings.map((w, i) => (
        <p key={i} role="alert">
          {w}
        </p>
      ))}
      {previous && (
        <details open className="compare">
          <summary>Compare with previous assessment</summary>
          <div className="compare-grid">
            <div className="compare-col">
              <small>
                Previous · {previous.result.status}
                {previous.result.strength
                  ? " · " + previous.result.strength
                  : ""}
              </small>
              <p>{previous.result.summary}</p>
            </div>
            <div className="compare-col current">
              <small>
                Current · {r.status}
                {r.strength ? " · " + r.strength : ""}
              </small>
              <p>{r.summary}</p>
            </div>
          </div>
          <div className="compare-meta">
            <small>
              Support · {previous.result.strength ?? previous.result.status} →{" "}
              {r.strength ?? r.status}
            </small>
            <small>Removed from previous input</small>
            {citesRemoved()}
          </div>
        </details>
      )}
      {r.steps.length > 0 && (
        <>
          <small>Evidence path</small>
          <ol className="graph">
            {r.steps.map((s, i) => (
              <li key={i}>
                {i > 0 && s.link !== "evidence gap" && (
                  <svg
                    width="24"
                    height="100%"
                    aria-hidden="true"
                    className="edge"
                  >
                    <path
                      d="M12 0V500"
                      stroke="currentColor"
                      strokeDasharray={
                        s.link === "shared request" ? "none" : "4 4"
                      }
                    />
                  </svg>
                )}
                <button
                  className="node"
                  onClick={() =>
                    setActive(job.snapshot.find((x) => x.id === s.refs[0]))
                  }
                >
                  <b>{i + 1}</b>
                  <span>
                    {i > 0 && <small>{s.link}</small>}
                    {s.label}
                  </span>
                </button>
                {cites(s.refs)}
              </li>
            ))}
          </ol>
          <p className="note">
            Checks confirm source IDs only. Links and image readings require
            review.
          </p>
        </>
      )}
      {active && (
        <div className="inspect">
          <div className="row">
            <small>Snapshot source</small>
            <button
              aria-label="Close source"
              onClick={() => setActive(undefined)}
            >
              <X />
            </button>
          </div>
          <Excerpt e={active} />
          {exclude && (
            <button
              onClick={() => {
                exclude(active);
                setActive(undefined);
              }}
            >
              Exclude from next analysis
            </button>
          )}
        </div>
      )}
      {r.alternatives.map((a, i) => (
        <details key={i}>
          <summary>Alternative · {a.label}</summary>
          {a.strength && <small>{a.strength} support</small>}
          {cites(a.refs)}
          {a.against.length > 0 && (
            <>
              <p>Evidence against</p>
              {cites(a.against)}
            </>
          )}
          <p>{a.missing}</p>
        </details>
      ))}
      <h3>Next check</h3>
      <p>{r.next_check}</p>
      {r.fix && (
        <details open>
          <summary>Proposed fix</summary>
          <p>{r.fix.label}</p>
          {cites(r.fix.refs)}
          <p>Risk — {r.fix.risk}</p>
          <p>Validate — {r.fix.test}</p>
          <p>Rollback — {r.fix.rollback}</p>
        </details>
      )}
    </article>
  );
  function citesRemoved() {
    const missing = previous!.snapshot.filter(
      (e) => !job.snapshot.some((x) => x.id === e.id),
    );
    return (
      <p>{missing.map((e) => e.source + " #" + e.seq).join(", ") || "None"}</p>
    );
  }
}
