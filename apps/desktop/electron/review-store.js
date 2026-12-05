import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { applyFileReview } from "@encelium/agent-core";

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
  const { remaining, changes, skipped, checkpoint } = await applyFileReview({
    folder: task.meta.folder, root: proposal.root, files: proposal.files, selected: Array.isArray(selected) ? selected : [],
    checkpoints: task.checkpoints, label,
  });
  if (remaining.length) await saveReview(task, proposal.root, remaining, proposal.id);
  else await discardReview(task);
  return { applied: changes.length, changes, skipped, checkpoint, remaining: remaining.length };
}
