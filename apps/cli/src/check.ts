import { spawn } from "node:child_process";
import { access, realpath } from "node:fs/promises";
import path from "node:path";
import { readReviewText, ReviewWorkspace } from "@encelium/agent-core";
import { printable } from "./terminal.ts";

const names = ["test", "typecheck", "lint", "check"] as const;
type CheckName = typeof names[number];
export interface ProjectCheck { name: CheckName; script: string }

export async function availableChecks(folder: string): Promise<ProjectCheck[]> {
  const target = await new ReviewWorkspace(folder).resolve("package.json");
  const source = await readReviewText(target);
  if (source === null) return [];
  let manifest;
  try { manifest = JSON.parse(source); } catch { throw new Error("The project’s package.json contains invalid JSON."); }
  return names.flatMap(name => typeof manifest?.scripts?.[name] === "string" && manifest.scripts[name].trim()
    ? [{ name, script: manifest.scripts[name] }] : []);
}

async function npmCli() {
  const bin = path.dirname(process.execPath);
  const candidates = [
    path.join(bin, "node_modules/npm/bin/npm-cli.js"),
    path.resolve(bin, "../lib/node_modules/npm/bin/npm-cli.js"),
    path.resolve(bin, "../share/nodejs/npm/bin/npm-cli.js"),
  ];
  for (const item of candidates) {
    try { await access(item); return item; } catch { /* Try the next Node installation layout. */ }
  }
  if (process.platform !== "win32") {
    for (const dir of (process.env.PATH ?? "").split(path.delimiter).filter(path.isAbsolute)) {
      const target = await realpath(path.join(dir, "npm")).catch(() => "");
      if (path.basename(target) === "npm-cli.js") return target;
    }
  }
  throw new Error("This project check needs npm from your local Node installation.");
}

export async function executeCheck(folder: string, check: ProjectCheck, signal: AbortSignal, output: (text: string) => void) {
  const npm = await npmCli();
  if (!(await availableChecks(folder)).some(item => item.name === check.name && item.script === check.script))
    throw new Error("The project script changed. Open /check to review it again.");
  signal.throwIfAborted();
  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: "0", CI: "1" };
  delete env.ENCELIUM_INVITE_CODE;
  delete env.ENCELIUM_API_KEY;
  const windows = process.platform === "win32";
  const child = spawn(process.execPath, [npm, "run", check.name], {
    cwd: folder, env, stdio: ["ignore", "pipe", "pipe"], detached: !windows, windowsHide: true,
  });
  let stopped = "";
  const stop = (reason: string) => {
    if (stopped || !child.pid) return;
    stopped = reason;
    if (windows) {
      const killer = spawn(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"),
        ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      killer.once("error", () => child.kill());
      killer.once("exit", code => { if (code !== 0 && child.exitCode === null) child.kill(); });
    } else {
      try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill(); }
    }
  };
  const cancel = () => stop("Interrupted");
  const timeout = setTimeout(() => stop("Timed out after 2 minutes"), 120_000);
  signal.addEventListener("abort", cancel, { once: true });
  let tail = "";
  const append = (text: string) => {
    tail = (tail + text).slice(-12_000);
    output(printable(tail));
  };
  child.stdout.setEncoding("utf8").on("data", append);
  child.stderr.setEncoding("utf8").on("data", append);
  try {
    const result = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject); child.once("close", resolve);
    });
    return { status: stopped || (result === 0 ? "Passed" : `Failed · exit ${result ?? "signal"}`), text: printable(tail).trimEnd() };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
