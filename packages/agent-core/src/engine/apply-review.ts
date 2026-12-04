import { randomUUID } from "node:crypto";
import { link, mkdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Checkpoints } from "./checkpoints.ts";
import type { FileChange } from "./events.ts";
import { ReviewWorkspace, readReviewText, type ProposedFile } from "./review.ts";

/** Apply reviewed text changes, keeping stale and unselected proposals for later. */
export async function applyFileReview({ folder, root, files, selected, checkpoints, label }: {
  folder: string;
  root: string;
  files: ProposedFile[];
  selected: readonly string[];
  checkpoints?: Checkpoints;
  label: string;
}) {
  if (path.relative(root, await realpath(folder))) throw new Error("The project folder changed.");
  const workspace = new ReviewWorkspace(root);
  const included = new Set(selected);
  const remaining: ProposedFile[] = [];
  const skipped: string[] = [];
  const changes: FileChange[] = [];
  let checkpoint: Awaited<ReturnType<Checkpoints["create"]>> | null = null;
  for (const entry of files) {
    if (!included.has(entry.path)) { remaining.push(entry); continue; }
    let temp: string | undefined;
    try {
      const dest = await workspace.resolve(entry.path);
      if (await readReviewText(dest) !== entry.before) throw new Error("File changed after the review.");
      if (checkpoints) {
        checkpoint ??= await checkpoints.create(label);
        await checkpoints.remember(dest);
      }
      if (entry.after === null) {
        if (await readReviewText(await workspace.resolve(entry.path)) !== entry.before) throw new Error("File changed.");
        await rm(dest);
      } else {
        await mkdir(path.dirname(dest), { recursive: true });
        temp = await workspace.resolve(path.join(path.dirname(entry.path), `.encelium-review-${randomUUID()}.tmp`));
        await writeFile(temp, entry.after, { flag: "wx" });
        if (await readReviewText(await workspace.resolve(entry.path)) !== entry.before) throw new Error("File changed.");
        if (entry.before === null) await link(temp, dest);
        else await rename(temp, dest);
      }
      changes.push({ path: entry.path, change: entry.before === null ? "created" : entry.after === null ? "deleted" : "changed" });
    } catch {
      skipped.push(entry.path);
      remaining.push(entry);
    } finally {
      if (temp) await rm(temp, { force: true }).catch(() => {});
    }
  }
  return { changes, skipped, checkpoint, remaining };
}
