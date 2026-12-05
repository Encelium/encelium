import { emitKeypressEvents, type Key } from "node:readline";
import { PassThrough } from "node:stream";
import { isWebSearch } from "../../../packages/ui/src/search-status.ts";
import type { AgentEvent, Language, ProposedFile } from "@encelium/agent-core";
import { changeLines } from "./project.ts";
import { characters, frame, type Entry, type Row, type Surface } from "./layout.ts";
import { Terminal, printable } from "./terminal.ts";

export interface Choice { label: string; value: string; detail?: string }
type Waiter = { finish: (value: string | null) => void; kind: "message" | "reply" | "secret" | "choose" };
const safe = (text: string) => printable(text).replace(/\r/g, "");

export class WorkspaceScreen extends Terminal {
  readonly view: Surface = {
    model: "", provider: "", project: "", mode: "", session: "", credentialNeeded: false, tokens: 0, pending: 0,
    entries: [], plan: [], scroll: 0, active: false, phase: "", doing: false, frame: 0, queued: "",
    label: "Message", draft: "", caret: 0, hidden: false,
  };
  private readonly keys = new PassThrough();
  private readonly lang: Language;
  private readonly color = !Object.hasOwn(process.env, "NO_COLOR");
  private readonly raw = !!process.stdin.isRaw;
  private operation?: AbortController;
  private waiter?: Waiter;
  private selection = 0;
  private choices?: Choice[];
  private palette = false;
  private dismissCompletions = false;
  private sendQueued = false;
  private savedDraft = "";
  private savedCaret = 0;
  private followingDraft = "";
  private typed: string[] = [];
  private recalled = -1;
  private beforeRecall = "";
  private pasteBuffer: string | null = null;
  private streamId = "";
  private streamText = "";
  private streamed?: Entry;
  private drawTimer?: ReturnType<typeof setTimeout>;
  private motion?: ReturnType<typeof setInterval>;
  private oldLines: string[] = [];
  private maxScroll = 0;
  private workUntil = 0;
  private laterPhase = "";
  private lastFolder = "";
  private fileChoices: Choice[] = [];
  private onStop: () => void;
  private commandChoices: Choice[];
  readonly resize = () => {
    this.oldLines = [];
    if (!this.closed) process.stderr.write("\x1b[2J");
    this.schedule();
  };
  closed = false;

  constructor(lang: Language, signal: AbortSignal, commands: Choice[]) {
    super({ language: lang, plain: true, json: false });
    this.lang = lang;
    this.commandChoices = commands;
    process.stderr.write("\x1b[?1049h\x1b[?2004h\x1b[2J");
    emitKeypressEvents(this.keys);
    this.keys.on("keypress", this.onKey);
    process.stdin.setRawMode(true);
    process.stdin.pipe(this.keys);
    process.stdin.once("end", this.close);
    process.stderr.on("resize", this.resize);
    this.onStop = () => signal.removeEventListener("abort", this.close);
    signal.addEventListener("abort", this.close, { once: true });
    if (signal.aborted) this.close();
  }

  close = () => {
    if (this.closed) return;
    this.closed = true;
    this.operation?.abort();
    this.waiter?.finish(null);
    this.onStop();
    process.stdin.off("end", this.close);
    process.stderr.off("resize", this.resize);
    process.stdin.unpipe(this.keys);
    this.keys.destroy();
    process.stdin.setRawMode(this.raw);
    process.stdin.pause();
    clearTimeout(this.drawTimer);
    clearInterval(this.motion);
    process.stderr.write("\x1b[0m\x1b[?25h\x1b[?2004l\x1b[?1049l");
  };

  begin() { this.operation = new AbortController(); return this.operation.signal; }
  setFiles(folder: string, files: string[]) {
    this.lastFolder = folder;
    this.fileChoices = files.map((value) => ({ label: value, value }));
    this.schedule();
  }
  hasFiles(folder: string) { return this.lastFolder === folder; }
  reset() {
    this.view.entries = [];
    this.view.plan = [];
    this.view.scroll = 0;
    this.streamed = undefined;
    this.streamId = "";
    this.followingDraft = "";
    this.setDraft("");
    this.typed = [];
    this.view.queued = "";
    this.sendQueued = false;
    this.recalled = -1;
    this.setFiles("", []);
  }
  private add(title: string, rows: Row[]) {
    const entry: Entry = { title, rows };
    this.view.entries.push(entry);
    if (this.view.entries.length > 400) this.view.entries.shift();
    this.schedule();
    return entry;
  }
  message(title: string, text: string) { return this.add(title, [{ text: safe(text) }]); }
  override info(text: string) { if (text.trim()) this.message("Workspace", text); }
  override result(text: string) {
    if (this.streamed) {
      this.streamed.rows = [{ text: safe(text) }];
      this.streamed.cached = undefined;
    } else if (text.trim()) this.message("Encelium", text);
    this.streamed = undefined;
    this.schedule();
  }
  override settle() {
    this.view.phase = "";
    this.view.active = false;
    this.workUntil = 0;
    this.laterPhase = "";
    clearInterval(this.motion);
    this.motion = undefined;
    this.schedule();
  }
  override event(event: AgentEvent) {
    switch (event.type) {
      case "status": {
        this.view.active = true;
        const doing = event.phase === "working";
        const title = this.lang === "ar" ? (doing ? "يعمل" : "يفكّر") : (doing ? "Doing" : "Thinking");
        const label = event.text.startsWith(title) ? event.text : title + " · " + event.text;
        if (!doing && Date.now() < this.workUntil && this.color) { this.laterPhase = label; break; }
        this.laterPhase = "";
        if (doing) this.workUntil = Date.now() + 340;
        this.view.phase = label;
        this.view.doing = doing;
        this.view.searching = isWebSearch(event.phase, event.text);
        if (this.color) this.motion ??= setInterval(() => {
          if (this.laterPhase && Date.now() >= this.workUntil) {
            this.view.phase = this.laterPhase; this.view.doing = false; this.view.searching = false; this.laterPhase = "";
          }
          this.view.frame++; this.schedule();
        }, 160);
        break;
      }
      case "message-delta":
        if (event.id !== this.streamId) {
          this.streamId = event.id;
          this.streamText = "";
          this.streamed = this.message("Encelium", "");
        }
        this.streamText += event.text;
        if (this.streamed) {
          this.streamed.rows = [{ text: safe(this.streamText.split(/\nNEXT:/i, 1)[0]!) }];
          this.streamed.cached = undefined;
        }
        break;
      case "plan":
        this.view.plan = [{ text: event.title, tone: "accent" }, ...event.steps.map(step => ({
          text: (step.status === "done" ? "✓ " : step.status === "active" ? "› " : "· ") + step.label,
        }))];
        if ((process.stderr.columns || 80) < 100) this.add("Plan", [...this.view.plan]);
        break;
      case "activity": this.message("Activity", event.text); break;
      case "error": this.message("Request", [event.message, event.suggestion].filter(Boolean).join("\n")); break;
      case "done": this.settle(); break;
      default: return;
    }
    this.schedule();
  }
  schedule() {
    if (this.closed || this.drawTimer) return;
    this.drawTimer = setTimeout(() => { this.drawTimer = undefined; this.renderScreen(); }, 16);
  }
  private fileMention() {
    return this.view.mode === "Work" && this.waiter?.kind === "message" && /(?:^|\s)@([^\s@]*)$/.exec(this.view.draft.slice(0, this.view.caret));
  }
  private menu() {
    if (this.dismissCompletions && !this.choices && !this.palette) return null;
    let choices = this.choices;
    let query = this.view.draft.toLowerCase();
    let title = this.view.label;
    const mention = this.fileMention();
    if (!choices && this.waiter?.kind === "message") {
      if (this.palette || /^\/[^\s]*$/.test(query)) {
        choices = this.commandChoices; title = "Commands"; query = query.replace(/^\//, "");
      } else if (mention) {
        choices = this.fileChoices; title = "Project files"; query = mention[1]!.toLowerCase();
      }
    }
    if (!choices) return null;
    const matches = choices.filter(item => (item.label + " " + (item.detail || "")).toLowerCase().includes(query));
    if (choices === this.commandChoices && query) matches.sort((a, b) =>
      Number(b.value === "/" + query) - Number(a.value === "/" + query));
    this.selection = Math.min(this.selection, Math.max(0, matches.length - 1));
    return { title, matches, mention };
  }
  private renderScreen() {
    const menu = this.menu();
    this.view.picker = menu ? { title: menu.title, index: this.selection,
      rows: menu.matches.map(item => ({ text: item.label + (item.detail ? "   " + item.detail : "") })),
      hint: "↑ ↓ select   Enter choose   Esc back" } : undefined;
    const scene = frame(this.view, process.stderr.columns || 80, process.stderr.rows || 24, this.color);
    this.maxScroll = scene.maxScroll;
    this.view.scroll = Math.min(this.view.scroll, this.maxScroll);
    let output = "";
    for (let i = 0; i < Math.max(scene.lines.length, this.oldLines.length); i++) {
      if (scene.lines[i] !== this.oldLines[i]) output += `\x1b[${i + 1};1H\x1b[2K${scene.lines[i] || ""}`;
    }
    this.oldLines = scene.lines;
    output += scene.cursor && !this.view.hidden ? `\x1b[${scene.cursor.row};${scene.cursor.col}H\x1b[?25h` : "\x1b[?25l";
    process.stderr.write(output);
  }
  private setDraft(value: string, caret = value.length) {
    this.dismissCompletions = false;
    this.view.draft = value;
    this.view.caret = caret;
    this.selection = 0;
    this.schedule();
  }
  private moveLine(down: boolean) {
    const { draft, caret } = this.view;
    const start = caret ? draft.lastIndexOf("\n", caret - 1) + 1 : 0;
    const end = draft.indexOf("\n", caret);
    if (down ? end === -1 : start === 0) return false;
    const targetStart = down ? end + 1 : start <= 1 ? 0 : draft.lastIndexOf("\n", start - 2) + 1;
    const targetEnd = down ? draft.indexOf("\n", targetStart) : start - 1;
    const column = characters(draft.slice(start, caret)).length;
    const target = draft.slice(targetStart, targetEnd === -1 ? undefined : targetEnd);
    this.setDraft(draft, targetStart + characters(target).slice(0, column).join("").length);
    return true;
  }
  private insert(value: string) {
    const { draft, caret } = this.view;
    const text = safe(value).slice(0, Math.max(0, 128_000 - draft.length));
    this.setDraft(draft.slice(0, caret) + text + draft.slice(caret), caret + text.length);
  }
  private async wait(label: string, active: AbortSignal, kind: Waiter["kind"], choices?: Choice[]) {
    if (this.closed || active.aborted) return null;
    const composing = kind === "message";
    if (!composing && !this.waiter && this.view.draft) this.followingDraft = this.view.draft;
    this.view.label = label;
    this.view.hidden = kind === "secret";
    this.choices = choices;
    this.palette = false;
    this.setDraft(composing ? this.followingDraft : "");
    if (composing) this.followingDraft = "";
    return new Promise<string | null>((resolve) => {
      const abort = () => finish(null);
      const finish = (value: string | null) => {
        active.removeEventListener("abort", abort);
        this.waiter = undefined;
        this.view.hidden = false;
        this.choices = undefined;
        this.palette = false;
        this.view.label = "Message";
        this.setDraft(this.followingDraft);
        this.followingDraft = "";
        resolve(value);
      };
      this.waiter = { kind, finish };
      active.addEventListener("abort", abort, { once: true });
    });
  }
  read(label: string, active: AbortSignal, hidden = false) { return this.wait(label, active, hidden ? "secret" : "reply"); }
  compose(active: AbortSignal) {
    if (this.view.queued) {
      const queued = this.view.queued;
      this.view.queued = "";
      if (this.sendQueued) { this.sendQueued = false; return Promise.resolve(queued); }
      this.setDraft([queued, this.view.draft].filter(Boolean).join("\n"));
    }
    this.followingDraft = this.view.draft;
    return this.wait("Message", active, "message");
  }
  finishTurn(success: boolean) { this.sendQueued = success && !!this.view.queued; }
  pick(label: string, choices: Choice[], active: AbortSignal) { return this.wait(label, active, "choose", choices); }
  async inspect(files: ProposedFile[], rewind: boolean, active: AbortSignal) {
    const choices = files.map(file => ({ label: file.path, value: file.path,
      detail: file.after === null ? "Delete" : file.before === null ? "Create" : "Edit" }));
    const chosen = choices.length === 1 ? choices[0]!.value : await this.pick("Choose a file to review", choices, active);
    const file = files.find(item => item.path === chosen);
    if (!file) return [];
    return await this.document((rewind ? "Rewind · " : "Proposed change · ") + file.path, changeLines(file), async () => {
      const action = await this.pick("Review · PgUp / PgDn to read", [
        { label: "Back to conversation", value: "back" },
        { label: rewind ? "Restore this file" : "Apply this change", value: "apply", detail: file.path },
      ], active);
      return action === "apply" ? [file.path] : [];
    });
  }
  async preview(file: string, text: string, active: AbortSignal) {
    const use = await this.document(file, [{ text }], () => this.pick("File preview · PgUp / PgDn to read", [
      { label: "Back to conversation", value: "back" }, { label: "Mention in next message", value: "mention" },
    ], active));
    if (use === "mention") this.insert((this.view.draft ? " " : "") + JSON.stringify(file) + " ");
  }
  async offerCheckResult(title: string, result: { status: string; text: string }, active: AbortSignal) {
    const action = await this.pick(title + " · " + result.status, [
      { label: "Back to conversation", value: "back" },
      { label: "Use output in next message", value: "insert" },
    ], active);
    if (action === "insert") this.insert(`\n${title} · ${result.status}\n${result.text}\n`);
  }
  private async document<T>(title: string, rows: Row[], interact: () => Promise<T>) {
    const { entries, scroll } = this.view;
    this.view.entries = [{ title, rows }];
    this.view.scroll = Number.MAX_SAFE_INTEGER;
    try { return await interact(); } finally {
      this.view.entries = entries;
      this.view.scroll = scroll;
      this.schedule();
    }
  }
  paste(active: AbortSignal) { return this.wait("Multiline message · Alt+Enter for a new line", active, "reply"); }

  private onKey = (value: string | undefined, key: Key = {}) => {
    const name = key.name;
    if (name === "paste-start") { this.pasteBuffer = ""; return; }
    if (name === "paste-end") {
      if (this.pasteBuffer !== null) this.insert(this.pasteBuffer);
      this.pasteBuffer = null; return;
    }
    if (this.pasteBuffer !== null) {
      if (this.pasteBuffer.length < 128_000) this.pasteBuffer += name === "return" || name === "enter" ? "\n" : value ?? "";
      return;
    }
    if (name === "pageup" || name === "pagedown") {
      const page = Math.max(2, (process.stderr.rows || 24) - 10);
      this.view.scroll = Math.min(this.maxScroll, Math.max(0, this.view.scroll + (name === "pageup" ? page : -page)));
      this.schedule(); return;
    }
    if (key.ctrl && name === "d" && !this.view.draft) { this.close(); return; }
    if (key.ctrl && name === "o" && this.waiter?.kind === "message") {
      this.followingDraft = this.view.draft;
      this.waiter.finish("/sessions"); return;
    }
    if (name === "escape" || (key.ctrl && name === "c")) {
      if (this.palette) { this.palette = false; this.setDraft(this.savedDraft, this.savedCaret); }
      else if (this.waiter && this.waiter.kind !== "message") this.waiter.finish(null);
      else if (this.view.active || !this.waiter) this.operation?.abort();
      else if (name === "escape" && this.menu()) this.dismissCompletions = true;
      else this.setDraft("");
      this.schedule(); return;
    }
    if (key.ctrl && name === "p" && this.waiter?.kind === "message") {
      if (!this.palette) { this.savedDraft = this.view.draft; this.savedCaret = this.view.caret; this.palette = true; this.setDraft(""); }
      return;
    }
    const menu = this.menu();
    if (menu && (name === "up" || name === "down")) {
      this.selection = Math.max(0, Math.min(menu.matches.length - 1, this.selection + (name === "up" ? -1 : 1)));
      this.schedule(); return;
    }
    if ((name === "return" && (key.meta || key.shift)) || (name === "j" && key.ctrl) || name === "enter" && key.sequence === "\n") {
      if (!this.view.hidden && !this.choices) this.insert("\n");
      return;
    }
    if (name === "return" || name === "enter" || name === "tab" && menu) {
      if (!this.waiter) {
        if (this.view.active && !this.view.queued && this.view.draft.trim() && !this.view.draft.trimStart().startsWith("/")) {
          this.view.queued = this.view.draft.trim(); this.setDraft("");
        }
        return;
      }
      if (menu) {
        const item = menu.matches[this.selection];
        if (!item) return;
        if (menu.mention && !this.palette && !this.choices) {
          const from = this.view.caret - (menu.mention[1]!.length + 1);
          const ref = (item.value.includes(" ") ? JSON.stringify(item.value) : item.value) + " ";
          this.setDraft(this.view.draft.slice(0, from) + ref + this.view.draft.slice(this.view.caret), from + ref.length);
          return;
        }
        if (name === "tab" && !this.choices) { this.palette = false; this.setDraft(item.value + " "); return; }
        if (this.palette) this.followingDraft = this.savedDraft;
        this.waiter.finish(item.value);
      } else {
        const text = this.view.draft;
        if (this.waiter.kind === "message" && text.trim()) { this.typed.unshift(text); this.typed.length = Math.min(100, this.typed.length); }
        this.recalled = -1;
        this.waiter.finish(text);
      }
      return;
    }
    const { draft, caret } = this.view;
    if (name === "up" || name === "down") {
      if (!this.view.hidden && this.moveLine(name === "down")) return;
      if (name === "up" && !this.waiter && this.view.queued && !draft) {
        this.setDraft(this.view.queued); this.view.queued = ""; return;
      }
      if (this.waiter?.kind !== "message") return;
      if (this.recalled === -1) this.beforeRecall = draft;
      this.recalled = Math.min(this.typed.length - 1, Math.max(-1, this.recalled + (name === "up" ? 1 : -1)));
      this.setDraft(this.typed[this.recalled] ?? this.beforeRecall); return;
    }
    if (name === "end" && !draft) { this.view.scroll = 0; this.schedule(); return; }
    if (name === "left" || name === "backspace" || name === "right" || name === "delete") {
      const left = name === "left" || name === "backspace";
      const step = left ? -(characters(draft.slice(0, caret)).at(-1)?.length || 0) : characters(draft.slice(caret))[0]?.length || 0;
      if (name === "backspace" || name === "delete") {
        this.setDraft(draft.slice(0, Math.min(caret, caret + step)) + draft.slice(Math.max(caret, caret + step)), Math.min(caret, caret + step));
      } else this.setDraft(draft, caret + step);
    } else if (name === "home" || key.ctrl && name === "a") this.setDraft(draft, 0);
    else if (name === "end" || key.ctrl && name === "e") this.setDraft(draft);
    else if (key.ctrl && name === "u") this.setDraft(draft.slice(caret), 0);
    else if (key.ctrl && name === "l") this.resize();
    else if (!key.ctrl && !key.meta && value && !value.startsWith("\x1b")) this.insert(value);
  };
}
