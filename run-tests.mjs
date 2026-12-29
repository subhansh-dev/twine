import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
const python = resolve(
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
for (const [exe, args] of [
  [python, ["-m", "pytest", "-q"]],
  [process.execPath, ["test_window.mjs"]],
  [process.execPath, ["test_watcher.mjs"]],
]) {
  const result = spawnSync(exe, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
