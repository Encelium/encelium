import { AgentSession, Checkpoints, FileReview, Workspace, splitNextLine,
  type Language, type ModelConnection } from "@encelium/agent-core";
import { isWebSearch } from "../../../packages/ui/src/search-status.ts";
import { requireModel } from "./model.ts";
import { announceReview } from "./project.ts";
import type { SavedSession } from "./session.ts";
import type { Terminal } from "./terminal.ts";

export type Prompt = (question: string) => Promise<string | null>;
export interface Usage { inputTokens: number; outputTokens: number; ms: number }

export async function runRequest({ state, connection, language, prompt, terminal, signal, ask, usage, save, desktopActivity }: {
  state: SavedSession;
  connection: ModelConnection;
  language: Language;
  prompt: string;
  terminal: Terminal;
  signal: AbortSignal;
  ask?: Prompt;
  usage: Usage;
  save: () => Promise<void>;
  desktopActivity?: (working: boolean, searching?: boolean) => void;
}) {
  if (state.pending.length) {
    announceReview(state, terminal);
    terminal.info("Finish this draft with /review or /discard before starting another task.");
    return 3;
  }
  const { scope, folder } = state;
  const model = requireModel(connection, !!ask);
  terminal.record({ type: "run-start", model: model.model, session: state.id || undefined, scope,
    folder: scope === "work" ? folder : undefined });
  const draft = scope === "work" ? new FileReview(folder) : undefined;
  const run = new AgentSession(prompt, {
    connection: model, review: draft, terminalReview: scope === "work", workspace: draft?.workspace ?? new Workspace(folder),
    checkpoints: new Checkpoints(folder), language, detail: "short", check: false, answerOnly: scope === "ask",
    history: state.messages, maxTurns: 16,
  });
  const messages = new Map<string, string>();
  let done = false;
  let needsInput = false;
  const cancel = () => { desktopActivity?.(false); run.stop(); };
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  run.onEvent((event) => {
    terminal.event(event);
    switch (event.type) {
      case "status": if (!signal.aborted) desktopActivity?.(true, isWebSearch(event.phase, event.text)); break;
      case "message-delta":
        messages.set(event.id, (messages.get(event.id) ?? "") + event.text);
        break;
      case "done": done = true; break;
      case "usage":
        usage.inputTokens += event.inputTokens;
        usage.outputTokens += event.outputTokens;
        usage.ms += event.ms;
        break;
      case "permission": run.respond(event.requestId, false); break;
      case "question": {
        desktopActivity?.(false);
        const { requestId, question, options } = event;
        terminal.info(question + (options.length ? "\n" + options.map((option, i) => `  ${i + 1}. ${option}`).join("\n") : ""));
        if (!ask) {
          needsInput = true;
          run.stop();
          break;
        }
        void ask("Your answer › ").then((answer) => {
          if (!answer?.trim()) { run.stop(); return; }
          run.answer(requestId, /^\d+$/.test(answer.trim()) ? options[Number(answer) - 1] ?? answer : answer);
        }, () => run.stop());
        break;
      }
    }
  });
  try { await run.finished; }
  finally { desktopActivity?.(false); signal.removeEventListener("abort", cancel); terminal.settle(); }
  if (!done || signal.aborted) return signal.aborted ? 130 : needsInput ? 3 : 1;
  const { text, next } = splitNextLine([...messages.values()].at(-1) ?? "");
  terminal.result(text);
  terminal.record({ type: "result", text, suggestions: next });
  if (next.length && terminal.interactive) terminal.info("Try next\n" + next.map((item) => "  › " + item).join("\n"));
  state.messages = run.messages;
  state.title ||= prompt.trim().replace(/\s+/g, " ").slice(0, 72);
  state.pending = draft?.changes() ?? [];
  await save();
  if (state.pending.length) {
    announceReview(state, terminal);
    return 3;
  }
  return 0;
}
