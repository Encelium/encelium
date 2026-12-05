import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { ChatMessage, ProposedFile, RequestScope } from "@encelium/agent-core";

export interface SavedSession {
  id: string;
  scope: RequestScope;
  folder: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
  pending: ProposedFile[];
  rewind: ProposedFile[];
}

export function newSession(id: string, scope: RequestScope, folder: string): SavedSession {
  return { id, scope, folder, title: "", updatedAt: 0, messages: [], pending: [], rewind: [] };
}

export async function sessionState(store: Awaited<ReturnType<typeof openSession>> | null, scope?: RequestScope, folder?: string) {
  const previous = store?.previous;
  const selected = scope ?? previous?.scope ?? (folder ? "work" : "ask");
  if (previous && previous.scope !== selected) throw new Error(`This saved session uses ${previous.scope} mode. Open it without a mode flag.`);
  if (selected === "ask" && folder !== undefined) throw new Error("Use project mode to connect a folder.");
  const root = selected === "ask" ? homedir() : await projectFolder(folder ?? previous?.folder ?? process.cwd());
  if (previous && selected === "work" && path.relative(previous.folder, root)) throw new Error("This session belongs to a different project folder.");
  return previous ?? newSession(store?.id ?? "", selected, root);
}

const home = () => path.resolve(process.env.ENCELIUM_CLI_HOME || path.join(homedir(), ".encelium-cli"));
const directory = () => path.join(home(), "sessions");
const validName = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const deviceName = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const file = (id: string) => path.join(directory(), id + ".json");

export async function projectFolder(given: string): Promise<string> {
  const folder = await realpath(given);
  const profile = path.relative(folder, await realpath(home()).catch(() => home()));
  if (!(await stat(folder)).isDirectory() || folder === path.parse(folder).root ||
    folder === homedir() || (!path.isAbsolute(profile) && profile !== ".." && !profile.startsWith(".." + path.sep))) {
    throw new Error("Choose a project folder instead of a drive, home directory, or folder containing the CLI profile.");
  }
  return folder;
}

async function load(id: string): Promise<SavedSession | null> {
  try { return JSON.parse(await readFile(file(id), "utf8")) as SavedSession; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listSessions() {
  const names = await readdir(directory()).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const sessions = await Promise.all(names.filter((name) => name.endsWith(".json") && validName.test(name.slice(0, -5)))
    .map((name) => load(name.slice(0, -5))));
  return sessions.filter((session) => session !== null).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function sessionList(sessions: SavedSession[]) {
  return sessions.map(({ id, title, scope, pending }) => ({ id, title, scope, pending: pending.length }));
}

export function formatSessions(sessions: ReturnType<typeof sessionList>) {
  return sessions.map((item) => `${item.id}  ${item.scope}  ${item.title || "(untitled)"}${item.pending ? `  (${item.pending} to review)` : ""}`).join("\n") || "No saved sessions.";
}

export async function openSession(id: string = randomUUID().slice(0, 8)) {
  if (!validName.test(id) || deviceName.test(id)) throw new Error("Use 1–48 lowercase letters, numbers, dashes or underscores for a session name. System device names are reserved.");
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const lock = path.join(directory(), id + ".lock");
  const handle = await open(lock, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error(`Session "${id}" is already open. After a crash, remove ${lock} once the previous process has exited.`);
    throw error;
  });
  const close = async () => { await handle.close(); await rm(lock, { force: true }); };
  try {
    return {
      id, previous: await load(id), close,
      async save(session: SavedSession) {
        const target = file(id);
        const temp = `${target}.${randomUUID()}.tmp`;
        try {
          await writeFile(temp, JSON.stringify({ ...session, updatedAt: Date.now() }), { mode: 0o600, flag: "wx" });
          await rename(temp, target);
        } finally { await rm(temp, { force: true }); }
      },
    };
  } catch (error) { await close(); throw error; }
}
