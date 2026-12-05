import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import type { Language, RequestScope } from "@encelium/agent-core";
import { openSession, listSessions, sessionState, sessionList, formatSessions } from "./session.ts";
import { modelSettings } from "./model.ts";
import { runRequest } from "./request.ts";
import { enterWorkspace } from "./workspace.ts";
import { Terminal, printable } from "./terminal.ts";
import { DesktopIndicator } from "./desktop-indicator.ts";

const help = `Encelium · AI workspace for your terminal

  encelium                            Open the terminal workspace
  encelium --folder PATH              Open the workspace in project mode
  encelium --session NAME             Resume a saved workspace
  encelium ask [question]             Start in Ask or send one question
  encelium work --folder PATH [task]  Start with a project or propose edits
  encelium sessions                   List saved sessions
  encelium demo                       See the terminal experience offline

  --session NAME       Save or resume a named conversation
  --lang en|ar         Reply in English or Arabic
  --json               JSON Lines on stdout, for scripts
  --plain              Turn off animation and color
  --no-desktop-indicator   Keep activity inside the terminal
  --base-url URL       Use your own model endpoint
  --model ID           Choose a model
  --provider PROTOCOL  openai (default) or anthropic

  In the workspace, /connect adds your credential and /help lists commands.
  For scripts, set ENCELIUM_INVITE_CODE or ENCELIUM_API_KEY as appropriate.`;

function parse() {
  return parseArgs({ allowPositionals: true, options: {
  folder: { type: "string" }, session: { type: "string" }, lang: { type: "string", default: "en" },
  json: { type: "boolean", default: false }, plain: { type: "boolean", default: false },
  "no-desktop-indicator": { type: "boolean", default: false },
  "base-url": { type: "string" }, model: { type: "string" }, provider: { type: "string" },
  help: { type: "boolean", short: "h" },
  } });
}
const args = (() => {
  try { return parse(); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(printable(message) + "\nRun encelium --help.\n");
    process.exit(2);
  }
})();
const [command = "workspace", ...words] = args.positionals;
const input = args.values;
const terminal = new Terminal({ json: input.json, plain: input.plain, language: input.lang === "ar" ? "ar" : "en" });
const localDesktop = !process.env.SSH_CONNECTION && !process.env.SSH_TTY &&
  (process.platform === "win32" || process.platform === "darwin" || !!(process.env.WAYLAND_DISPLAY || process.env.DISPLAY));
const indicator = terminal.interactive && localDesktop && !input.plain && !input["no-desktop-indicator"] ? new DesktopIndicator() : undefined;
const aborter = new AbortController();
const stop = () => aborter.abort();
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
process.once("SIGHUP", stop);

async function demo() {
  indicator?.setWorking(true);
  terminal.info("Encelium · October receipts · offline demo");
  terminal.event({ type: "status", phase: "thinking", text: "Thinking about the receipts" });
  await wait(1000, undefined, { signal: aborter.signal });
  terminal.event({ type: "plan", title: "Receipt handoff", steps: [{ label: "Read the receipts", status: "done" }, { label: "Draft a CSV", status: "active" }] });
  terminal.event({ type: "status", phase: "working", text: "Doing · Drafting receipts.csv" });
  await wait(1300, undefined, { signal: aborter.signal });
  terminal.event({ type: "done", summary: "Demo complete" });
  const text = "Four sample receipts total $132.75. In a real project, the CSV would wait for your review.";
  terminal.record({ type: "result", text });
  terminal.result(text);
}

async function runBatch(scope: RequestScope, language: Language, prompt: string) {
  if (!prompt) throw new Error("Add a question or task after the command for non-interactive use.");
  if (scope === "work" && input.folder === undefined && !input.session) throw new Error("Choose a folder with --folder PATH.");
  const store = scope === "work" || input.session ? await openSession(input.session) : null;
  try {
    if (scope === "work" && input.folder === undefined && !store?.previous) throw new Error("Choose a folder with --folder PATH.");
    const state = await sessionState(store, scope, input.folder);
    const connection = modelSettings({ url: input["base-url"], provider: input.provider, model: input.model });
    return await runRequest({
      state, connection, language, prompt, terminal, signal: aborter.signal,
      usage: { inputTokens: 0, outputTokens: 0, ms: 0 }, save: () => store?.save(state) ?? Promise.resolve(),
    });
  } finally { await store?.close(); }
}

async function main() {
  if (input.help || command === "help") { process.stdout.write(help + "\n"); return 0; }
  if (command === "demo") { await demo(); return 0; }
  if (command === "sessions") {
    const sessions = sessionList(await listSessions());
    terminal.record({ type: "sessions", sessions });
    terminal.result(formatSessions(sessions));
    return 0;
  }
  if (command !== "workspace" && command !== "ask" && command !== "work") throw new Error("Unknown command. Run encelium --help.");
  if (input.lang !== "en" && input.lang !== "ar") throw new Error("Choose en or ar for --lang.");
  const initial = words.join(" ").trim();
  if (terminal.interactive) {
    const connection = modelSettings({ url: input["base-url"], provider: input.provider, model: input.model });
    return enterWorkspace({ terminal, signal: aborter.signal, language: input.lang, connection,
      scope: command === "workspace" ? undefined : command, folder: input.folder, session: input.session, initial,
      fullscreen: !input.plain && process.env.TERM !== "dumb", desktopActivity: indicator?.setWorking });
  }
  if (command === "workspace") {
    if (input.json || input.folder || input.session) throw new Error("The workspace needs a terminal. Use ask or work for scripts.");
    process.stdout.write(help + "\n");
    return 0;
  }
  return runBatch(command, input.lang, initial);
}

try { process.exitCode = await main(); }
catch (error) {
  if (aborter.signal.aborted) process.exitCode = 130;
  else {
    const message = error instanceof Error ? error.message : String(error);
    if (input.json) terminal.record({ type: "error", message });
    else terminal.info(message);
    process.exitCode = 1;
  }
} finally {
  indicator?.close();
  terminal.settle();
  process.removeListener("SIGINT", stop);
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGHUP", stop);
}
