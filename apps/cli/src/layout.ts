import stringWidth from "string-width";
import { printable, searchSphere } from "./terminal.ts";
import { terminalMark } from "./brand.ts";

export type Tone = "normal" | "muted" | "accent" | "strong" | "selected" | "add" | "remove";
export interface Row { text: string; tone?: Tone }
export interface Entry { title: string; rows: Row[]; cached?: { columns: number; lines: Row[] } }
export interface Surface {
  model: string; provider: string; project: string; mode: string; session: string; credentialNeeded: boolean;
  tokens: number; pending: number; entries: Entry[]; plan: Row[]; scroll: number;
  phase: string; frame: number; doing: boolean; searching?: boolean; active: boolean; queued: string;
  label: string; draft: string; caret: number; hidden: boolean;
  picker?: { title: string; rows: Row[]; index: number; hint: string };
}

const styles: Record<Tone, string> = {
  normal: "", muted: "2", accent: "36", strong: "1", selected: "1;7", add: "32", remove: "31",
};
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const ascii = /^[\x20-\x7e]*$/;
export const characters = (text: string) => ascii.test(text) ? text.split("") : Array.from(segmenter.segment(text), part => part.segment);
const width = (text: string) => ascii.test(text) ? text.length : stringWidth(text);
export function clip(text: string, limit: number) {
  if (width(text) <= limit) return text;
  if (ascii.test(text)) return text.slice(0, limit);
  let out = "", used = 0;
  for (const ch of characters(text)) {
    const size = width(ch);
    if (used + size > limit) break;
    out += ch;
    used += size;
  }
  return out;
}

function wrap(text: string, limit: number): string[] {
  const lines: string[] = [];
  for (const paragraph of printable(text).replace(/\t/g, "    ").split("\n")) {
    if (width(paragraph) <= limit) { lines.push(paragraph); continue; }
    let line = "", used = 0;
    for (const ch of characters(paragraph)) {
      const size = width(ch);
      if (used && used + size > limit) { lines.push(line); line = ""; used = 0; }
      line += ch;
      used += size;
    }
    lines.push(line);
  }
  return lines;
}

function entryLines(entry: Entry, columns: number) {
  if (entry.cached?.columns === columns) return entry.cached.lines;
  const lines: Row[] = [{ text: entry.title, tone: entry.title === "You" ? "accent" : "strong" }];
  for (const row of entry.rows) {
    const content = entry.title === "Encelium" ? markdownLines(row.text) : [row];
    for (const part of content) for (const text of wrap(part.text, columns)) lines.push({ text, tone: part.tone });
  }
  lines.push({ text: "" });
  entry.cached = { columns, lines };
  return lines;
}

// Keep code indentation intact and make headings, quotations and code distinguishable in a transcript.
function markdownLines(text: string): Row[] {
  let fence = "";
  return text.split("\n").map(line => {
    const marker = /^\s*(`{3,}|~{3,})([^\s]*)\s*$/.exec(line);
    if (marker && (!fence || marker[1]!.startsWith(fence))) {
      const closing = !!fence;
      fence = closing ? "" : marker[1]!;
      return { text: closing ? "╰─" : "╭─ " + (marker[2] || "code"), tone: "muted" };
    }
    if (fence) return { text: "│ " + line };
    if (/^#{1,6}\s/.test(line)) return { text: line.replace(/^#{1,6}\s+/, ""), tone: "strong" };
    if (line.startsWith("> ")) return { text: "▏ " + line.slice(2), tone: "muted" };
    return { text: line.replace(/^(\s*)[-*] /, "$1• ").replace(/\*\*([^*\n]+)\*\*/g, "$1") };
  });
}

export function frame(view: Surface, columns: number, height: number, color: boolean) {
  const w = Math.max(1, columns - 1);
  const h = Math.max(1, height);
  const paint = (text: string, tone: Tone = "normal") => color && styles[tone] && text ? "\x1b[" + styles[tone] + "m" + text + "\x1b[0m" : text;
  const clean = (text: string) => printable(text).replace(/\s+/g, " ");
  if (w < 26 || h < 9) return { lines: [clip("Encelium · enlarge terminal", w)], cursor: null, maxScroll: 0 };
  const wide = w >= 99;
  const railWidth = wide ? Math.min(34, Math.floor(w * .26)) : 0;
  const pane = w - railWidth;
  const inner = pane - 5;
  const lines = [paint("  ENCELIUM", "strong") + paint(clip("   /   " + clean(view.project), w - 10), "muted"),
    paint("─".repeat(w), "muted")];
  const inputWidth = Math.max(4, w - 7);
  const editorText = view.hidden ? "" : view.draft;
  const draft = wrap(editorText, inputWidth);
  const before = wrap(editorText.slice(0, view.caret), inputWidth);
  const caretLine = before.length - 1;
  const inputRows = Math.min(4, Math.max(1, Math.floor(h / 6)));
  const start = Math.max(0, caretLine - inputRows + 1);
  const visible = draft.slice(start, start + inputRows);
  const picker = view.picker;
  const slots = picker ? Math.min(6, Math.max(1, Math.floor((h - 7) / 3)), Math.max(1, picker.rows.length)) : 0;
  const bodyHeight = Math.max(0, h - 6 - visible.length - (picker ? slots + 1 : 0));
  const rail: Row[] = [
    { text: "SESSION", tone: "accent" }, { text: view.session }, { text: "" },
    { text: "MODEL", tone: "accent" }, { text: view.model || "Choose a model" },
    { text: view.provider, tone: "muted" }, { text: view.credentialNeeded ? "/connect for access" : view.mode, tone: "muted" }, { text: "" },
    ...(view.pending ? [{ text: `${view.pending} files to review`, tone: "strong" as Tone }, { text: "/review", tone: "muted" as Tone }, { text: "" }] : []),
    ...view.plan,
  ];
  let body: Row[] = [];
  if (!view.entries.length) {
    const mark = bodyHeight >= 9 ? terminalMark(bodyHeight < 13 || inner < 30) : [];
    const top = Math.max(0, Math.floor((bodyHeight - mark.length - 4) / 2));
    body = Array.from({ length: top }, () => ({ text: "" }));
    body.push(...mark.map(text => ({ text })), { text: "" },
      { text: view.mode === "Work" ? "What are we working on?" : "What would you like to ask?", tone: "strong" },
      { text: view.mode === "Work" ? "Describe a change, or use @ to point to a file." : "Ask a question, or use /work to open a project.", tone: "muted" },
      ...(view.credentialNeeded ? [{ text: "Use /connect to add your invite code.", tone: "muted" as Tone }] : []));
  } else for (const entry of view.entries) for (const row of entryLines(entry, inner)) body.push(row);
  const maxScroll = Math.max(0, body.length - bodyHeight);
  const offset = view.entries.length ? Math.max(0, maxScroll - Math.min(view.scroll, maxScroll)) : 0;
  for (let i = 0; i < bodyHeight; i++) {
    const row = body[offset + i];
    const left = clip(cleanRow(row?.text || ""), inner);
    let line = "  " + paint(left, row?.tone);
    if (wide) {
      const side = rail[i - 1];
      line += " ".repeat(Math.max(0, pane - 2 - width(left))) + paint("│", "muted") + "  " + paint(clip(clean(side?.text || ""), railWidth - 3), side?.tone);
    }
    lines.push(line);
  }
  const vapor = (view.doing ? ["╵┊╵", "┊╎┊", "╎·╎", "·╵·"] : ["  ╵", "  ╎", "  ·", "   "])[view.frame % 4];
  const icon = view.searching ? ` ${searchSphere(view.frame)} ` : vapor;
  const status = view.phase ? `${icon}  ${clean(view.phase)}` : view.scroll && maxScroll ? "↑ Earlier lines · PgDn to continue" :
    view.pending ? `${view.pending} proposed ${view.pending === 1 ? "change" : "changes"} · /review` : "";
  lines.push(paint(clip("  " + status, w), "accent"));
  if (picker) {
    lines.push(paint(clip("  " + clean(picker.title), w), "strong"));
    const top = Math.max(0, picker.index - slots + 1);
    for (let i = 0; i < slots; i++) {
      const row = picker.rows[top + i];
      lines.push("  " + paint(clip((top + i === picker.index && row ? "› " : "  ") + clean(row?.text || "No matches"), w - 3), top + i === picker.index ? "selected" : "muted"));
    }
  }
  const label = view.hidden ? clean(view.label) : picker ? "Filter" : clean(view.label);
  lines.push(paint(clip("╭─ " + label + " " + "─".repeat(w), w), "accent"));
  const editorY = lines.length + 1;
  for (let i = 0; i < visible.length; i++) {
    const placeholder = view.hidden ? "Input hidden" : picker ? "Type to filter…" : view.active ? "Draft your follow-up…" : "Write a message…";
    lines.push(paint("│ ", "accent") + (editorText ? visible[i] : paint(placeholder, "muted")));
  }
  const hint = picker?.hint || (view.queued ? "Queued · " + clean(view.queued) + "   ↑ edit" : view.active ?
    "Enter queue follow-up   Esc interrupt   PgUp history" : "Enter send   Alt+Enter newline   Ctrl+P commands   Ctrl+O sessions   PgUp history");
  lines.push(paint(clip("╰─ " + clean(view.model || view.mode) + " · " + view.mode + (view.tokens ? ` · ${view.tokens.toLocaleString("en-US")} tokens` : ""), w), "muted"));
  lines.push(paint(clip("  " + hint, w), "muted"));
  return { lines, maxScroll, cursor: { row: editorY + caretLine - start, col: 3 + width(before.at(-1) || "") } };
}

function cleanRow(text: string) { return printable(text).replace(/\n/g, " ").replace(/\t/g, "    "); }
