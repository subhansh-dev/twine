import { useState } from "react";
import { GitCommitHorizontal } from "lucide-react";
import { api } from "./api";
import type { Draft } from "./Editor";

type Commit = {
  repo: string;
  sha: string;
  title: string;
  at: string | null;
  files: { path: string; patch: string; clipped: boolean }[];
  omitted: number;
  more: boolean;
};
export function Github({
  base,
  review,
}: {
  base: string;
  review: (draft: Draft) => void;
}) {
  const [url, change] = useState("");
  const [commit, set] = useState<Commit>();
  const [indexes, select] = useState<number[]>([]);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    wait(true);
    fail("");
    set(undefined);
    select([]);
    try {
      const data: Commit = await api(base + "/github", { url: url.trim() });
      set(data);
      select([0]);
    } catch (err) {
      fail(String(err));
    } finally {
      wait(false);
    }
  }
  const selected = commit?.files.filter((_, i) => indexes.includes(i)) ?? [];
  const text = commit
    ? [
        (commit.at ?? "Undated") +
          " GitHub commit " +
          commit.repo +
          "@" +
          commit.sha +
          " (deployment unconfirmed)",
        commit.title,
        ...selected.map(
          (f) =>
            "File: " +
            f.path +
            (f.clipped ? " [excerpt]" : "") +
            "\n" +
            f.patch,
        ),
      ].join("\n")
    : "";
  const lines = text.split("\n").length;
  const large = new TextEncoder().encode(text).length + lines * 150 > 35000;
  return (
    <>
      <small>
        <GitCommitHorizontal /> GitHub / Read-only
      </small>
      <h2>Inspect a commit</h2>
      <p>
        Paste a public commit URL with its full SHA. Twine requests the patch
        from GitHub without credentials. Nothing goes to Google at this step.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <label>
          Commit URL
          <input
            required
            maxLength={320}
            type="url"
            placeholder="https://github.com/owner/repo/commit/…"
            value={url}
            disabled={busy}
            onChange={(e) => {
              change(e.target.value);
              set(undefined);
              fail("");
            }}
          />
        </label>
        <button className="primary" disabled={busy || !url.trim()}>
          {busy ? "Fetching…" : "Preview commit"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {commit && (
        <>
          <h3>{commit.title || commit.sha.slice(0, 12)}</h3>
          <small>
            {commit.repo} / {commit.sha.slice(0, 10)}
          </small>
          <p className="note">
            A commit timestamp does not establish when a change was deployed.
            GitHub may truncate patches.
          </p>
          {commit.more && <p>Only the first page of files is shown.</p>}
          {commit.omitted > 0 && (
            <p>{commit.omitted} files have no readable patch.</p>
          )}
          <div className="patches">
            {commit.files.map((file, i) => (
              <div key={i}>
                <label>
                  <input
                    type="checkbox"
                    checked={indexes.includes(i)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...indexes, i]
                          : indexes.filter((x) => x !== i),
                      )
                    }
                  />
                  {file.path} {file.clipped ? "(excerpt)" : ""}
                </label>
                {indexes.includes(i) && <pre>{file.patch}</pre>}
              </div>
            ))}
          </div>
          {large && (
            <p role="alert">
              Large selection. Trim the patch in review to stay within the
              analysis budget.
            </p>
          )}
          <button
            className="primary"
            disabled={!indexes.length}
            onClick={() => review({ source: "GitHub", text })}
          >
            Review selected changes
          </button>
        </>
      )}
    </>
  );
}
