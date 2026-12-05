import { readdir } from "node:fs/promises";
import { structuredPatch } from "diff";
import { applyFileReview, ReviewWorkspace, type FileChange, type ProposedFile } from "@encelium/agent-core";
import type { SavedSession } from "./session.ts";
import type { Terminal } from "./terminal.ts";
import type { Row } from "./layout.ts";

type Ask = (question: string) => Promise<string | null>;
const kind = (file: ProposedFile): FileChange["change"] => file.before === null ? "created" : file.after === null ? "deleted" : "changed";

export function changeLines(file: ProposedFile): Row[] {
  const patch = structuredPatch(file.path, file.path, file.before ?? "", file.after ?? "", "", "", { context: 3, timeout: 150 });
  if (!patch) return [{ text: "Before", tone: "remove" }, { text: file.before ?? "(new file)" },
    { text: "After", tone: "add" }, { text: file.after ?? "(deleted)" }];
  const rows: Row[] = [];
  for (const hunk of patch.hunks) {
    rows.push({ text: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`, tone: "accent" });
    for (const line of hunk.lines) rows.push({ text: line, tone: line.startsWith("+") ? "add" : line.startsWith("-") ? "remove" : "normal" });
  }
  return rows.length ? rows : [{ text: file.after === null ? "Delete empty file" : "Create empty file" }];
}

export async function fileIndex(folder: string, signal: AbortSignal): Promise<string[]> {
  const workspace = new ReviewWorkspace(folder);
  const ignore = new Set(["node_modules", "dist", "out", "build", "coverage", "target", "vendor", "__pycache__"]);
  const dirs = ["."];
  const names: string[] = [];
  for (let i = 0; i < dirs.length && i < 300 && names.length < 2500 && !signal.aborted; i++) {
    const dir = dirs[i]!;
    const entries = await readdir(await workspace.resolve(dir), { withFileTypes: true }).catch(() => []);
    for (const item of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name.startsWith(".") || item.isSymbolicLink() || ignore.has(item.name)) continue;
      const rel = dir === "." ? item.name : dir + "/" + item.name;
      if (item.isDirectory() && dirs.length < 300) dirs.push(rel);
      else if (item.isFile()) names.push(rel);
      if (names.length >= 2500) break;
    }
  }
  return names;
}

export async function projectFiles(folder: string, terminal: Terminal) {
  const workspace = new ReviewWorkspace(folder);
  const names = (await readdir(await workspace.resolve("."), { withFileTypes: true }))
    .filter((entry) => !entry.name.startsWith(".") && !entry.isSymbolicLink())
    .map((entry) => entry.name + (entry.isDirectory() ? "/" : "")).sort().slice(0, 100);
  terminal.info(names.length ? names.map((name) => "  " + name).join("\n") : "This project is empty.");
}

export function announceReview(state: SavedSession, terminal: Terminal) {
  terminal.record({ type: "review-ready", count: state.pending.length, session: state.id,
    files: state.pending.map((file) => ({ path: file.path, change: kind(file) })) });
  const count = state.pending.length;
  const action = terminal.interactive ? "/review to inspect" : `encelium --session ${state.id}`;
  terminal.info(`${count} proposed file ${count === 1 ? "change" : "changes"} · ${action}`);
}

export async function review(state: SavedSession, terminal: Terminal, ask: Ask, save: () => Promise<void>, rewind = false,
  inspect?: (files: ProposedFile[]) => Promise<string[]>) {
  const files = rewind ? state.rewind.map((file) => ({ path: file.path, before: file.after, after: file.before })) : state.pending;
  if (!files.length) { terminal.info(rewind ? "There is no change to rewind." : "There are no proposed changes."); return; }
  const selected = inspect ? await inspect(files) : await inspectByNumber(files, terminal, ask, rewind);
  if (!selected.length) return;
  const result = await applyFileReview({ folder: state.folder, root: state.folder, files, selected, label: rewind ? "Rewind" : "Review" });
  const changed = new Set(result.changes.map((change) => change.path));
  if (rewind) state.rewind = state.rewind.filter((file) => !changed.has(file.path));
  else {
    if (changed.size) state.rewind = files.filter((file) => changed.has(file.path));
    state.pending = result.remaining;
  }
  await save();
  terminal.info(result.changes.map((change) => `  ✓ ${change.path}`).join("\n") || "No files changed.");
  if (result.skipped.length) terminal.info("Couldn’t apply these files. Their current contents or paths may have changed.\n" + result.skipped.join("\n"));
  if (!rewind && state.pending.length) terminal.info(`${state.pending.length} changes remain in /review.`);
}

async function inspectByNumber(files: ProposedFile[], terminal: Terminal, ask: Ask, rewind: boolean) {
  terminal.info(files.map((file, i) => `  ${i + 1}. ${kind(file)} · ${file.path}`).join("\n"));
  const choice = await ask("File numbers to inspect, or Enter to keep the draft › ");
  if (!choice?.trim()) return [];
  const numbers = choice.trim().split(/[ ,]+/);
  if (numbers.some((value) => !/^\d+$/.test(value) || !files[Number(value) - 1])) {
    terminal.info("Choose file numbers from the list.");
    return [];
  }
  const selected = [...new Set(numbers.map((value) => files[Number(value) - 1]!.path))];
  for (const file of files.filter((entry) => selected.includes(entry.path))) {
    terminal.info(file.path + "\n" + changeLines(file).map(row => row.text).join("\n"));
  }
  const confirm = await ask(rewind ? "Type rewind to restore these files › " : "Type apply to write these changes › ");
  return confirm?.trim().toLowerCase() === (rewind ? "rewind" : "apply") ? selected : [];
}
