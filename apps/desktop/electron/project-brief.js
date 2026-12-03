import { app } from "electron";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

async function briefFile(task) {
  const root = await realpath(task.meta.folder);
  const normalized = process.platform === "win32" ? root.toLowerCase() : root;
  const key = createHash("sha256").update(normalized).digest("hex");
  return path.join(app.getPath("userData"), "project-briefs", key + ".json");
}

export async function readBrief(task) {
  try { return JSON.parse(await readFile(await briefFile(task), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return { text: "", enabled: false }; throw error; }
}

export async function saveBrief(task, input) {
  const text = String(input?.text ?? "").trim().slice(0, 6000);
  const brief = { text, enabled: text.length > 0 && input.enabled === true };
  const file = await briefFile(task);
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(brief), { flag: "wx" });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }).catch(() => {}); }
  return brief;
}
