import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { listModels, readReviewText, ReviewWorkspace, splitNextLine, type Language, type ModelConnection, type RequestScope } from "@encelium/agent-core";
import { switchProvider } from "./model.ts";
import { announceReview, fileIndex, projectFiles, review } from "./project.ts";
import { runRequest } from "./request.ts";
import { formatSessions, listSessions, openSession, projectFolder, sessionList, sessionState, type SavedSession } from "./session.ts";
import { Terminal, printable } from "./terminal.ts";
import { WorkspaceScreen } from "./screen.ts";
import { availableChecks, executeCheck } from "./check.ts";

const commands = [
  ["/help", "Show these commands"], ["/ask", "Start a chat without tools"], ["/work [folder]", "Start a project in a folder"],
  ["/new", "Start a fresh session in this mode"], ["/sessions", "List saved sessions"], ["/resume ID", "Reopen a session"],
  ["/history", "Show recent turns"], ["/status", "Show model, folder, usage and draft status"],
  ["/connect", "Enter an invite code or API key"], ["/provider", "Choose the default or a custom endpoint"],
  ["/models", "List models from the current provider"], ["/model ID", "Switch model for subsequent requests"],
  ["/paste", "Compose a multiline message"], ["/files", "Browse project files"], ["/review", "Inspect proposed changes"],
  ["/check", "Run a project test, type check or lint script"],
  ["/rewind", "Review an undo of the last applied batch"], ["/discard", "Discard an unapplied draft"], ["/quit", "Exit the workspace"],
] as const;
const hints = commands.map(([command, description]) => `  ${command.padEnd(18)} ${description}`).join("\n");
const commandNames = commands.map(([command]) => command.split(" ")[0]!);

function lineEditor(terminal: Terminal, signal: AbortSignal) {
  let secret = false;
  let closed = false;
  let operation: AbortController | undefined;
  const output = Object.assign(new Writable({
    write(chunk, _encoding, done) { process.stderr.write(chunk, done); },
  }), { isTTY: true });
  const write = output.write.bind(output);
  // Suppress echo before it can enter the write buffer.
  output.write = (chunk: unknown, encoding?: BufferEncoding | ((error?: Error | null) => void), callback?: (error?: Error | null) => void) => {
    if (!secret) return typeof encoding === "string" ? write(chunk, encoding, callback) : write(chunk, encoding ?? callback);
    (typeof encoding === "function" ? encoding : callback)?.();
    return true;
  };
  Object.defineProperty(output, "columns", { get: () => process.stderr.columns });
  const resize = () => output.emit("resize");
  process.stderr.on("resize", resize);
  const input = createInterface({
    input: process.stdin, output, terminal: true, historySize: 100, removeHistoryDuplicates: true,
    completer(line) {
      const hits = line.startsWith("/") && !line.includes(" ") ? commandNames.filter((name) => name.startsWith(line)) : [];
      return [hits.length === 1 ? [hits[0] + " "] : hits, line];
    },
  });
  const stop = () => { operation?.abort(); input.close(); };
  signal.addEventListener("abort", stop, { once: true });
  input.on("close", () => { closed = true; operation?.abort(); });
  input.on("SIGINT", () => operation?.abort());
  input.on("history", (history) => { if (secret) history.shift(); });
  if (signal.aborted) stop();

  async function read(label: string, active: AbortSignal, hidden = false) {
    terminal.settle();
    if (closed || active.aborted) return null;
    secret = hidden;
    if (hidden) process.stderr.write(label);
    try { return await input.question(hidden ? "" : printable(label), { signal: active }); }
    catch (error) {
      if (closed || active.aborted) return null;
      throw error;
    } finally {
      secret = false;
      if (hidden) process.stderr.write("\n");
    }
  }

  function paste(active: AbortSignal): Promise<string | null> {
    if (closed || active.aborted) return Promise.resolve(null);
    terminal.settle();
    process.stderr.write("paste › ");
    return new Promise((resolve) => {
      const lines: string[] = [];
      const stopPaste = () => finish(null);
      const line = (text: string) => {
        if (text === "/send") finish(lines.join("\n"));
        else if (text === "/cancel") finish(null);
        else lines.push(text);
      };
      function finish(text: string | null) {
        input.off("line", line);
        active.removeEventListener("abort", stopPaste);
        resolve(text);
      }
      input.on("line", line);
      active.addEventListener("abort", stopPaste, { once: true });
    });
  }

  return {
    get closed() { return closed; },
    begin() { operation = new AbortController(); return operation.signal; },
    read,
    paste,
    close() {
      signal.removeEventListener("abort", stop);
      process.stderr.off("resize", resize);
      input.close();
    },
  };
}

export async function enterWorkspace(options: {
  terminal: Terminal; signal: AbortSignal; language: Language; connection: ModelConnection;
  scope?: RequestScope; folder?: string; session?: string; initial: string; fullscreen: boolean;
  desktopActivity?: (working: boolean, searching?: boolean) => void;
}) {
  const { signal, language } = options;
  let connection = options.connection;
  let store = await openSession(options.session);
  let state: SavedSession;
  try {
    const folder = !store.previous && !options.scope && options.fullscreen && !options.folder
      ? await projectFolder(process.cwd()).catch(() => undefined) : options.folder;
    state = await sessionState(store, options.scope, folder);
  }
  catch (error) { await store.close(); throw error; }
  const screen = options.fullscreen ? new WorkspaceScreen(language, signal, commands.map(([label, detail]) =>
    ({ label, value: label.split(" ")[0]!, detail }))) : undefined;
  const terminal = screen ?? options.terminal;
  const editor = screen ?? lineEditor(terminal, signal);
  const usage = { inputTokens: 0, outputTokens: 0, ms: 0 };
  const save = () => store.save(state);
  const project = () => state.scope === "work";
  const access = () => connection.usageInStream && !connection.apiKey ? " · invite needed" : "";
  const scopeLabel = () => project() ? `Work · ${state.folder}` : "Ask · chat without tools";
  const stateLine = () => `${scopeLabel()}\n  ${connection.model || "Choose a model"} · session ${state.id}${access()}`;
  let indexing: AbortController | undefined;
  function refresh() {
    if (!screen) return;
    Object.assign(screen.view, { model: connection.model, provider: connection.usageInStream ? "Encelium gateway" : new URL(connection.baseUrl).host, mode: project() ? "Work" : "Ask",
      project: project() ? path.basename(state.folder) : "Conversation", session: state.title || state.id,
      tokens: usage.inputTokens + usage.outputTokens, credentialNeeded: !!access(), pending: state.pending.length });
    if (project() && !screen.hasFiles(state.folder)) {
      indexing?.abort();
      const task = new AbortController();
      indexing = task;
      const folder = state.folder;
      screen.setFiles(folder, []);
      void fileIndex(folder, task.signal).then(files => {
        if (!task.signal.aborted && screen.hasFiles(folder)) screen.setFiles(folder, files);
      }).catch(() => {});
    }
    screen.schedule();
  }
  function restoreScreen() {
    if (!screen) return;
    indexing?.abort();
    screen.reset();
    for (const msg of state.messages) {
      if ((msg.role === "user" || msg.role === "assistant") && typeof msg.content === "string" && msg.content.trim()) {
        screen.message(msg.role === "user" ? "You" : "Encelium", splitNextLine(msg.content).text);
      }
    }
    refresh();
  }
  const history = () => {
    const recent = state.messages.filter((message) => message.role !== "tool" && typeof message.content === "string" && message.content.trim()).slice(-8);
    terminal.info(recent.length ? recent.map((message) =>
      `${message.role === "user" ? "You" : "Encelium"}\n${splitNextLine(String(message.content)).text}`).join("\n\n") : "This session has no messages yet.");
  };

  async function switchSession(scope?: RequestScope, folder?: string, id?: string) {
    if (id === state.id) { terminal.info("This session is already open."); return; }
    const nextStore = await openSession(id);
    let nextState: SavedSession;
    try {
      if (id && !nextStore.previous) throw new Error(`Session "${id}" was not found. Use /sessions to see available sessions.`);
      nextState = await sessionState(nextStore, scope, folder);
    } catch (error) { await nextStore.close(); throw error; }
    const oldStore = store;
    store = nextStore;
    state = nextState;
    usage.inputTokens = 0; usage.outputTokens = 0; usage.ms = 0;
    await oldStore.close();
    if (screen) restoreScreen();
    else { terminal.info(stateLine()); if (id) history(); }
    if (state.pending.length) announceReview(state, terminal);
  }

  async function send(prompt: string, active: AbortSignal) {
    const ask = (text: string) => editor.read(text, active);
    if (screen && connection.usageInStream && !connection.apiKey && !state.pending.length) {
      const key = await editor.read("Encelium invite code · Esc to cancel", active, true);
      if (!key?.trim()) { screen.view.draft = prompt; screen.view.caret = prompt.length; return; }
      connection = { ...connection, apiKey: key.trim() }; refresh();
    }
    if (screen && !state.pending.length) {
      screen.message("You", prompt);
      screen.view.scroll = 0;
      screen.view.plan = [];
    }
    const code = await runRequest({ state, connection, language, prompt, terminal, signal: active, ask, usage, save,
      desktopActivity: options.desktopActivity });
    refresh();
    if (code === 3 && state.pending.length) await inspect(active);
    screen?.finishTurn(!active.aborted && !state.pending.length && (code === 0 || code === 3));
  }

  async function inspect(active: AbortSignal, rewind = false) {
    await review(state, terminal, label => editor.read(label, active), save, rewind,
      screen ? files => screen.inspect(files, rewind, active) : undefined);
    if (screen) { screen.setFiles("", []); refresh(); }
  }
  async function chooseSession(active: AbortSignal) {
    const items = sessionList(await listSessions());
    if (!screen || !items.length) { terminal.info(formatSessions(items)); return; }
    const id = await screen.pick("Resume a conversation", items.map(item => ({
      label: item.title || item.id, value: item.id, detail: item.scope + " · " + item.id,
    })), active);
    if (id) await switchSession(undefined, undefined, id);
  }

  async function command(text: string, active: AbortSignal) {
    const space = text.indexOf(" ");
    const name = space === -1 ? text : text.slice(0, space);
    const value = space === -1 ? "" : text.slice(space + 1).trim();
    const ask = (label: string) => editor.read(label, active);
    switch (name) {
      case "/help":
        if (screen) {
          const selected = await screen.pick("Commands", commands.filter(([label]) => label !== "/help").map(([label, detail]) =>
            ({ label, value: label.split(" ")[0]!, detail })), active);
          if (selected === "/quit") screen.close();
          else if (selected) await command(selected, active);
        } else terminal.info(hints);
        return;
      case "/ask": await switchSession("ask"); return;
      case "/work": {
        const folder = value.replace(/^(["'])(.*)\1$/, "$2") || (project() ? state.folder : process.cwd());
        await switchSession("work", folder);
        return;
      }
      case "/new": await switchSession(state.scope, project() ? state.folder : undefined); return;
      case "/sessions": await chooseSession(active); return;
      case "/resume":
        if (!value) { await chooseSession(active); return; }
        await switchSession(undefined, undefined, value); return;
      case "/history": history(); return;
      case "/status":
        terminal.info(`${stateLine()}\n  ${state.pending.length} to review · ${usage.inputTokens + usage.outputTokens} tokens · ${(usage.ms / 1000).toFixed(1)} s model time`); return;
      case "/connect": {
        const key = await editor.read(connection.usageInStream ? "Invite code (hidden) › " : "API key (hidden) › ", active, true);
        if (key?.trim()) { connection = { ...connection, apiKey: key.trim() }; terminal.info("Credential set for this workspace."); }
        return;
      }
      case "/provider":
        if (screen && !value) {
          const selected = await screen.pick("Model connection", [
            { label: "Encelus", detail: "Encelium gateway", value: "encelus" },
            { label: "OpenAI-compatible", detail: "Your endpoint and model", value: "openai" },
            { label: "Anthropic-compatible", detail: "Your endpoint and model", value: "anthropic" },
          ], active);
          if (!selected) return;
          if (selected === "encelus") {
            if (!connection.usageInStream) connection = switchProvider(selected);
          } else {
            const url = (await ask("API base URL"))?.trim();
            if (!url) return;
            const model = (await ask("Model ID"))?.trim();
            if (!model) return;
            const next = switchProvider(`${selected} ${url} ${model}`);
            const key = await editor.read("API key · optional for a local model", active, true);
            if (key === null) return;
            connection = { ...next, apiKey: key.trim() || undefined };
          }
          terminal.info(`Using ${connection.model} at ${new URL(connection.baseUrl).host}.`); return;
        }
        if (!value) { terminal.info(`${connection.protocol} · ${connection.baseUrl}\nUse /provider encelus or /provider openai|anthropic URL MODEL.`); return; }
        connection = switchProvider(value);
        terminal.info(`Using ${connection.model}. Use /connect if this provider requires a key.`); return;
      case "/models": {
        if (connection.usageInStream && !connection.apiKey) { terminal.info("Add your invite code with /connect first."); return; }
        const models = await listModels(connection, AbortSignal.any([active, AbortSignal.timeout(15_000)]))
          .catch(() => { throw new Error("Couldn’t list models. Check the endpoint with /provider and the credential with /connect."); });
        if (screen && models.length) {
          const id = await screen.pick("Choose a model", models.map(value => ({ label: value, value })), active);
          if (id) connection = { ...connection, model: id };
        } else terminal.info(models.slice(0, 40).join("\n") || "This endpoint returned no models.");
        return;
      }
      case "/model":
        if (screen && !value) { await command("/models", active); return; }
        if (!value) { terminal.info(`Model · ${connection.model || "(choose a model)"} · use /model ID to switch`); return; }
        connection = { ...connection, model: value };
        terminal.info(`Using ${value} for the next message.`); return;
      case "/paste": {
        if (!screen) terminal.info("Paste your message. On its own line, type /send to submit or /cancel to discard.");
        const pasted = await editor.paste(active);
        if (pasted?.trim()) await send(pasted, active);
        return;
      }
      case "/check": {
        if (!project()) { terminal.info("Use /work to open a project first."); return; }
        if (state.pending.length) { terminal.info("Apply or discard your draft first so the check runs against the files you reviewed."); return; }
        const checks = await availableChecks(state.folder);
        if (!checks.length) { terminal.info("No test, typecheck, lint or check script was found in this folder’s package.json."); return; }
        const chosen = screen ? await screen.pick("Project checks", checks.map(check => ({
          label: "npm run " + check.name, value: check.name, detail: check.script,
        })), active) : (value || await ask("Choose a check (" + checks.map(check => check.name).join(", ") + ") › "));
        const check = checks.find(item => item.name === chosen);
        if (!check) return;
        terminal.info(`npm run ${check.name}\n${check.script}\nFolder · ${state.folder}`);
        const approved = screen ? await screen.pick("Run project script?", [
          { label: "Back to conversation", value: "cancel" }, { label: "Run script", value: "run", detail: "npm run " + check.name },
        ], active) : await ask("Type run to start the script › ");
        if (approved !== "run") return;
        const title = "npm run " + check.name;
        const entry = screen?.message(title, "Starting…");
        try {
          if (screen) screen.event({ type: "status", phase: "working", text: title });
          options.desktopActivity?.(true);
          const result = await executeCheck(state.folder, check, active, text => {
            if (entry && screen) { entry.rows = [{ text }]; entry.cached = undefined; screen.schedule(); }
          }).finally(() => options.desktopActivity?.(false));
          if (screen && entry) {
            entry.title = title + " · " + result.status;
            entry.rows = [{ text: result.text || "(no output)" }]; entry.cached = undefined;
            screen.settle();
            if (!active.aborted) await screen.offerCheckResult(title, result, active);
          } else terminal.info(result.status + "\n" + result.text);
        } finally { screen?.settle(); }
        return;
      }
      case "/files": case "/review": case "/rewind": case "/discard":
        if (!project()) { terminal.info("Open a project with /work [folder] first."); return; }
        if (name === "/files" && screen) {
          const files = await fileIndex(state.folder, active);
          if (!files.length) { terminal.info("No project files to display."); return; }
          const file = await screen.pick("Project files", files.map(value => ({ label: value, value })), active);
          if (!file) return;
          const text = await readReviewText(await new ReviewWorkspace(state.folder).resolve(file));
          if (text === null) { terminal.info("This file is no longer in the project."); return; }
          await screen.preview(file, text, active);
        } else if (name === "/files") await projectFiles(state.folder, terminal);
        else if (name === "/review" || name === "/rewind") await inspect(active, name === "/rewind");
        else if (state.pending.length && (await ask("Type discard to clear the draft › "))?.trim() === "discard") {
          state.pending = [];
          await save();
          terminal.info("Draft discarded.");
        }
        return;
      default: terminal.info("Unknown command. Type /help.");
    }
  }

  try {
    if (screen) restoreScreen();
    else { terminal.heading("Encelium", "Terminal workspace"); terminal.info(`  ${stateLine()}\n  /help · /work · /resume\n`); }
    if (state.pending.length) announceReview(state, terminal);
    let initial = options.initial;
    while (!editor.closed && !signal.aborted) {
      const active = editor.begin();
      refresh();
      const folderName = path.basename(state.folder).slice(0, 24);
      const text = initial || (await (screen ? screen.compose(active) : editor.read(project() ? `work · ${folderName} › ` : "ask › ", active)))?.trim();
      initial = "";
      if (text === "/quit" || text === "/exit") break;
      if (!text) continue;
      try {
        if (text.startsWith("/")) await command(text, active);
        else await send(text, active);
      } catch (error) {
        if (!active.aborted) terminal.info(error instanceof Error ? error.message : String(error));
      }
      if (active.aborted && !editor.closed && !signal.aborted) terminal.info("Back at the prompt.");
    }
    return signal.aborted ? 130 : 0;
  } finally {
    indexing?.abort();
    editor.close();
    await store.close();
  }
}
