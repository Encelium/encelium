import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { Workspace } from "./workspace.ts";
import { missingFields, runTool, type ToolContext, type ToolResult } from "./tools.ts";

const LIMIT = 200 * 1024;
const MAX_FILES = 32;
const hidden = new Set([".git", "node_modules", ".encelium"]);
export type ProposedFile = { path: string; before: string | null; after: string | null };

/** Resolve within a real workspace, rejecting links, alternate streams, and internal paths. */
export class ReviewWorkspace extends Workspace {
  override async resolve(given: string): Promise<string> {
    const relative = path.relative(this.root, path.resolve(this.root, given || "."));
    const parts = relative ? relative.split(path.sep) : [];
    if (path.isAbsolute(relative) || parts.includes("..") || parts.some((part) => /[:\x00-\x1f]/.test(part) || hidden.has(part.toLowerCase()) ||
      (process.platform === "win32" && (/[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))))) {
      throw new Error("Choose a path within the project folder.");
    }
    let target = await realpath(this.root);
    // Revalidate the root on every access, including when applying a saved proposal.
    if (path.relative(this.root, target)) throw new Error("The project folder changed.");
    for (const part of parts) {
      target = path.join(target, part);
      const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (info?.isSymbolicLink()) throw new Error("Links are unavailable in Review changes.");
    }
    return target;
  }
}

export async function readReviewText(file: string): Promise<string | null> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.nlink !== 1 || info.size > LIMIT) throw new Error("Review supports text files up to 200 KB.");
    const bytes = await readFile(file);
    if (bytes.length > LIMIT || bytes.includes(0)) throw new Error("Review supports text files up to 200 KB.");
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export class FileReview {
  readonly workspace: ReviewWorkspace;
  private readonly draft = new Map<string, ProposedFile>();
  constructor(root: string) { this.workspace = new ReviewWorkspace(root); }
  changes(): ProposedFile[] { return [...this.draft.values()].filter((entry) => entry.before !== entry.after); }

  async run(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const fail = (output: string) => ({ output, isError: true });
    if (name === "update_plan" || name === "search_web") return runTool(name, args, ctx);
    if (!["list_files", "read_file", "write_file", "edit_file", "delete_file"].includes(name)) {
      return fail("Review changes only supports listing files and proposing text edits. Shell commands and moves cannot run in this mode.");
    }
    const missing = missingFields(name, args);
    if (missing.length) return fail(`Missing required fields: ${missing.join(", ")}.`);
    const file = await this.workspace.resolve(String(args.path ?? ""));
    if (name === "list_files") {
      const listing = await runTool(name, args, { ...ctx, workspace: this.workspace });
      const local = this.changes().filter((entry) => {
        const dir = this.workspace.display(file);
        return dir === "." || entry.path.startsWith(dir + "/");
      });
      return { output: [listing.output, ...local.map((entry) => `${entry.after === null ? "Proposed deletion" : "Proposed content"}: ${entry.path}`)].join("\n") };
    }
    const rel = this.workspace.display(file);
    const key = process.platform === "win32" ? rel.toLowerCase() : rel;
    const staged = this.draft.get(key);
    const before = staged ? staged.before : await readReviewText(file);
    const current = staged ? staged.after : before;
    if (name === "read_file") return current === null ? fail("File was not found.") : { output: current };
    if (!staged && this.draft.size >= MAX_FILES) return fail("A review can include up to 32 files.");
    let after: string | null = null;
    if (name === "write_file") after = String(args.content ?? "");
    else if (name === "edit_file") {
      const old = String(args.old_text ?? "");
      if (current === null || !old || current.split(old).length !== 2) return fail("old_text must match exactly once in the current file.");
      after = current.replace(old, () => String(args.new_text ?? ""));
    } else if (current === null) return fail("File was not found.");
    if (after !== null && (Buffer.byteLength(after) > LIMIT || after.includes("\0"))) return fail("Proposed text must be under 200 KB.");
    this.draft.set(key, { path: staged?.path ?? rel, before, after });
    return { output: `Staged ${rel} for review. The actual file has not changed.` };
  }
}
