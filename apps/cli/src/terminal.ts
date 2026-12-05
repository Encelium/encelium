import { stripVTControlCharacters } from "node:util";
import { isWebSearch } from "../../../packages/ui/src/search-status.ts";
import type { AgentEvent, Language } from "@encelium/agent-core";

// Carry the same idea as the desktop icon: a calm fissure while thinking,
// then a wider plume while working. Width stays fixed as the vapor rises.
const steam = {
  thinking: [["    ", "  ╵ "], ["  ╵ ", "  ╎ "], ["  ╎ ", "  · "], ["  · ", "  ╵ "]],
  working: [[" · ·", " ╵┊ "], [" ╵· ", "┊╎╵ "], ["·╎ ·", "╎┊╎ "], ["╎ · ", "·╎┊ "]],
};
const titles = { en: { thinking: "Thinking", working: "Doing" }, ar: { thinking: "يفكّر", working: "يعمل" } };
export function searchSphere(frame: number) {
  return ["◐", "◓", "◑", "◒"][frame % 4]!;
}
export const printable = (text: string) => stripVTControlCharacters(text)
  .replace(/\r\n/g, "\n").replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, "");

export class Terminal {
  private liveLines = 0;
  private frame = 0;
  private status: Extract<AgentEvent, { type: "status" }> | undefined;
  private nextStatus: Extract<AgentEvent, { type: "status" }> | undefined;
  private holdUntil = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly animated: boolean;
  private readonly json: boolean;
  private readonly language: Language;
  readonly interactive: boolean;

  constructor({ json, plain, language }: { json: boolean; plain: boolean; language: Language }) {
    this.json = json;
    this.language = language;
    this.interactive = !!process.stdin.isTTY && !!process.stdout.isTTY && !!process.stderr.isTTY && !json;
    this.animated = !!process.stderr.isTTY && !json && !plain && process.env.TERM !== "dumb" && !Object.hasOwn(process.env, "NO_COLOR");
  }

  private clear() {
    if (!this.liveLines) return;
    process.stderr.write("\x1b[1A\x1b[2K\r".repeat(this.liveLines));
    this.liveLines = 0;
  }

  private draw() {
    if (this.nextStatus && performance.now() >= this.holdUntil) {
      this.status = this.nextStatus;
      this.nextStatus = undefined;
    }
    if (!this.status) return;
    const { phase } = this.status;
    const limit = Math.max(1, Math.floor(((process.stderr.columns || 80) - 8) / 2));
    const label = [...this.label(this.status).replace(/\s+/g, " ")].slice(0, limit).join("");
    if (isWebSearch(phase, this.status.text)) {
      this.clear();
      process.stderr.write(`\x1b[36m ${searchSphere(this.frame++)}\x1b[0m  ${label}\n`);
      this.liveLines = 1;
      return;
    }
    const [higher, lower] = steam[phase][this.frame++ % steam[phase].length]!;
    this.clear();
    process.stderr.write(`\x1b[36m ${higher}\n ${lower}\n (◜)\x1b[0m  ${label}\n`);
    this.liveLines = 3;
  }

  private label({ phase, text }: Extract<AgentEvent, { type: "status" }>) {
    const title = titles[this.language][phase];
    const safeText = printable(text);
    return safeText.startsWith(title) ? safeText : `${title} · ${safeText}`;
  }

  settle() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.status = undefined;
    this.nextStatus = undefined;
    this.holdUntil = 0;
    this.clear();
  }

  info(text: string) {
    this.settle();
    if (!this.json) process.stderr.write(printable(text) + "\n");
  }

  heading(name: string, description: string) {
    this.settle();
    const badge = this.animated ? `\x1b[46;30;1m  ${name}  \x1b[0m` : `  ${name}`;
    process.stderr.write(`\n${badge}  ${description}\n`);
  }

  record(event: object) {
    if (this.json) process.stdout.write(JSON.stringify(event) + "\n");
  }

  result(text: string) {
    this.settle();
    if (!this.json && text.trim()) process.stdout.write(printable(text.trim()) + "\n");
  }

  event(event: AgentEvent) {
    if (event.type === "thinking-delta") return;
    if (this.json) {
      const { type } = event;
      if (type === "error") this.record({ type, message: event.message });
      else if (type === "activity") this.record({ type, text: event.text, file: event.file });
      else if (type !== "permission") this.record(event);
      return;
    }
    if (event.type === "status") {
      if (this.animated) {
        if (event.phase === "thinking" && performance.now() < this.holdUntil) {
          this.nextStatus = event;
          return;
        }
        this.nextStatus = undefined;
        if (event.phase === "working" && this.status?.phase !== "working") this.holdUntil = performance.now() + 250;
      }
      if (this.status?.text === event.text && this.status.phase === event.phase) return;
      this.status = event;
      if (this.animated) {
        this.draw();
        this.timer ??= setInterval(() => this.draw(), 135);
      } else if (this.interactive) {
        process.stderr.write(this.label(event) + "\n");
      }
      return;
    }
    if (event.type === "plan" && this.interactive) {
      this.info(event.title + "\n" + event.steps.map((step) =>
        `  ${step.status === "done" ? "✓" : step.status === "active" ? "›" : "·"} ${step.label}`).join("\n"));
    } else if (event.type === "activity" && this.interactive) {
      this.info("  " + event.text);
    } else if (event.type === "error") this.info(event.message);
    else if (event.type === "done") this.settle();
  }
}
