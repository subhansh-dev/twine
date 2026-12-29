import type { Report } from "./api";

// All source and model text is untrusted. Keep each line inside an inline
// code span and use only static text for headings and markdown structure.
function quote(text: string) {
  return "` " + text.replaceAll("`", "ˋ").replace(/[\r\n\t]/g, " ") + " `";
}
export function markdown(job: Report) {
  const r = job.result;
  const index = new Map(job.snapshot.map((e) => [e.id, e.seq]));
  function citations(ids: string[]) {
    return ids.map((id) => "#" + index.get(id)).join(", ") || "None";
  }
  const out = [
    "# Twine incident review",
    "",
    "Snapshot " +
      quote(job.id) +
      " · " +
      quote(job.model) +
      " · " +
      quote(r.status),
    "",
    "## Question",
    quote(job.question),
    "",
    "## Assessment",
    quote(r.summary),
    "Support — " + quote(r.strength ?? r.status),
    "Counterevidence — " + citations(r.against ?? []),
    ...(r.missing ?? []).map((m) => "- Missing — " + quote(m)),
    "Window omissions — " + (job.omitted ?? 0),
    ...(job.cutoff ? ["Replay cutoff — " + quote(job.cutoff)] : []),
    "",
    "Source IDs were checked against this snapshot. Relationships and image readings are interpretations. Review them before acting.",
    "",
  ];
  r.warnings.forEach((w) => out.push("- " + quote(w)));
  out.push("", "## Evidence path", "");
  r.steps.forEach((s, i) =>
    out.push(
      i +
        1 +
        ". " +
        quote(s.label) +
        " — " +
        (i ? quote(s.link) + " · " : "") +
        citations(s.refs),
    ),
  );
  for (const [i, a] of r.alternatives.entries()) {
    out.push(
      "",
      "## Alternative " + (i + 1),
      quote(a.label),
      "Support — " + quote(a.strength ?? "unspecified"),
      "",
      "- Related records — " + citations(a.refs),
      "- Contradictions — " + citations(a.against),
      "- Missing evidence — " + quote(a.missing),
    );
  }
  out.push("", "## Next check", quote(r.next_check));
  if (r.fix) {
    out.push(
      "",
      "## Proposed change (not executed by this report)",
      quote(r.fix.label),
      "",
      "- Evidence — " + citations(r.fix.refs),
      "- Risk — " + quote(r.fix.risk),
      "- Test — " + quote(r.fix.test),
      "- Rollback — " + quote(r.fix.rollback),
    );
  }
  out.push(
    "",
    "## Timeline and untimed sources",
    "",
    "Image bytes omitted. Review sanitized text for private information before sharing.",
    "",
  );
  for (const e of job.snapshot) {
    out.push(
      "- #" +
        e.seq +
        " · " +
        quote(e.at ?? "Untimed") +
        " · " +
        quote(e.source) +
        (e.req ? " · " + quote(e.req) : "") +
        " — " +
        quote(e.image ? "Image attachment" : e.text),
    );
  }
  return out.join("\n") + "\n";
}
