export type Evidence = {
  source_line?: number | null;
  kind?: string;
  warning?: string | null;
  received_at?: string;
  redaction_count?: number;
  id: string;
  seq: number;
  source: string;
  text: string;
  at: string | null;
  req: string;
  image: string | null;
};
export type Batch = {
  settings: { pool: number; inventory: number; expired: number };
  success: number;
  duration: number;
  timeouts: number;
  failures: { code: number; ref: string }[];
};
export type Claim = { label: string; refs: string[] };
export type Report = {
  cutoff?: string | null;
  omitted?: number;
  created_at?: string;
  model: string;
  id: string;
  question: string;
  snapshot: Evidence[];
  result: {
    status: string;
    strength?: string;
    against?: string[];
    missing?: string[];
    summary: string;
    warnings: string[];
    next_check: string;
    steps: (Claim & { link: string })[];
    alternatives: (Claim & {
      against: string[];
      missing: string;
      strength?: string;
    })[];
    fix: null | (Claim & { risk: string; test: string; rollback: string });
  };
};
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const res = await fetch("/api/cases" + path, {
    method,
    headers: { "X-Twine": "1", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Error(data.detail || "Local service returned " + res.status);
  return data;
}
export function mask(x: string) {
  return x
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
      "[MASKED]",
    )
    .replace(/\b(?:authorization|cookie|set-cookie)\s*[:=].*$/gim, "[MASKED]")
    .replace(
      /\b(?:api[_-]?key|password|passwd|secret|(?:access[_-]?)?token|client_secret)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "[MASKED]",
    )
    .replace(
      /(?:[a-z][\w+.-]*:\/\/[^/\s]+:[^/\s]+@|bearer\s+[\w./+=-]+|(?:sk-|ghp_|AIza|AQ\.)[\w.-]{12,})/gi,
      "[MASKED]",
    );
}
export async function screenshot(ref: string, code: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 920;
  canvas.height = 340;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "white";
  c.fillRect(0, 0, 920, 340);
  c.fillStyle = "black";
  c.font = "26px monospace";
  c.fillText("DEMO STORE   /   CHECKOUT", 48, 64);
  c.font = "bold 52px Arial";
  c.fillText(code === 401 ? "Sign in again" : "Could not place order", 48, 158);
  c.font = "32px monospace";
  c.fillText("Request ID: " + ref, 48, 245);
  return canvas.toDataURL();
}
