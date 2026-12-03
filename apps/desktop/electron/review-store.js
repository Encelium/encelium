import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ReviewWorkspace, readReviewText } from "@encelium/agent-core";

const proposalFile = (task) => path.join(task.dir, "review.json");

export async function readReview(task) {
  try { return JSON.parse(await readFile(proposalFile(task), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

export async function saveReview(task, root, files, id = randomUUID()) {
  const draft = { id, root, files };
  const temp = path.join(task.dir, `review-${randomUUID()}.tmp`);
  try {
    await writeFile(temp, JSON.stringify(draft), { flag: "wx" });
    await rename(temp, proposalFile(task));
  } finally { await rm(temp, { force: true }).catch(() => {}); }
}

export function discardReview(task) { return rm(proposalFile(task), { force: true }); }

export async function applyReview(task, proposal, selected, label) {
  if (path.relative(proposal.root, await realpath(task.meta.folder))) throw new Error("The project folder changed.");
  const workspace = new ReviewWorkspace(proposal.root);
  const included = new Set(Array.isArray(selected) ? selected : []);
  const remaining = [];
  const skipped = [];
  let checkpoint = null;
  const changes = [];
  for (const entry of proposal.files) {
    if (!included.has(entry.path)) { remaining.push(entry); continue; }
    let temp;
    try {
      const dest = await workspace.resolve(entry.path);
      if (await readReviewText(dest) !== entry.before) throw new Error("File changed after the review.");
      checkpoint ??= await task.checkpoints.create(label);
      await task.checkpoints.remember(dest);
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
  if (remaining.length) await saveReview(task, proposal.root, remaining, proposal.id);
  else await discardReview(task);
  return { applied: changes.length, changes, skipped, checkpoint, remaining: remaining.length };
}
