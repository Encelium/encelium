import { useState, type MouseEvent } from "react";
import { Button, Dialog, Icon, type IconName, type RewindItem } from "@encelium/ui";
import type { Language } from "./bridge";
import type { RunSnapshot } from "./agent/electron";
import type { FileChange } from "./agent/types";
import type { Strings } from "./i18n";
import { QuestionCard } from "./QuestionCard";
import s from "./DesktopTools.module.css";

const en = {
  palette: "Command palette", search: "Find an app action…", none: "No matching actions",
  dock: "Run Dock", emptyDock: "Start a task to see it here.", running: "Working", question: "Needs your answer",
  permission: "Needs your approval", done: "Finished", error: "Stopped with a message",
  openChat: "Open chat", scratch: "Scratchpad", note: "Private note", noteHint: "Only shared if you add it to a draft and send it.",
  addDraft: "Add to draft", fileTrail: "File trail", emptyTrail: "No recorded changes to show.",
  created: "Created", changed: "Edited", deleted: "Deleted", moved: "Moved", openFile: "View file",
  turn: "Request {n}", rewind: "Rewind",
};
const ar: typeof en = {
  palette: "لوحة الأوامر", search: "ابحث عن إجراء في التطبيق…", none: "لا توجد إجراءات مطابقة",
  dock: "المهام الجارية", emptyDock: "ابدأ مهمة لتظهر هنا.", running: "قيد العمل", question: "بانتظار إجابتك",
  permission: "بانتظار موافقتك", done: "اكتملت", error: "توقفت مع رسالة",
  openChat: "فتح المحادثة", scratch: "المفكرة", note: "ملاحظة خاصة", noteHint: "تُشارك فقط إذا أضفتها إلى المسودة وأرسلتها.",
  addDraft: "إضافة إلى المسودة", fileTrail: "سجل الملف", emptyTrail: "لا توجد تغييرات مسجّلة.",
  created: "أُنشئ", changed: "عُدّل", deleted: "حُذف", moved: "نُقل", openFile: "عرض الملف",
  turn: "الطلب {n}", rewind: "التراجع",
};
export const desktopText = (language: Language) => language === "ar" ? ar : en;

export type PaletteAction = { id: string; label: string; icon: IconName; shortcut?: string; onRun: () => void };
export function CommandPalette({ language, actions, onClose }: { language: Language; actions: PaletteAction[]; onClose: () => void }) {
  const text = desktopText(language);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const filtered = actions.filter((action) => action.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const highlighted = filtered.length ? Math.min(selected ?? 0, filtered.length - 1) : -1;
  const activate = (action: PaletteAction) => { onClose(); action.onRun(); };
  return <Dialog open title={text.palette} onClose={onClose}>
    <div className={s.palette} onKeyDown={(event) => {
      if (event.nativeEvent.isComposing || !filtered.length) return;
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        activate(filtered[highlighted]!);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = (highlighted + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) % filtered.length;
        setSelected(next);
        if (event.target instanceof HTMLButtonElement) event.currentTarget.querySelectorAll("button")[next]?.focus();
      }
    }}>
      <label className={s.search}><Icon name="search" size={18} /><input type="search" dir="auto" placeholder={text.search}
        aria-label={text.search} value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} /></label>
      <ul className={s.list}>{filtered.map((action, index) => <li key={action.id}>
        <button type="button" data-highlight={index === highlighted || undefined} onFocus={() => setSelected(index)} onClick={() => activate(action)}>
          <Icon name={action.icon} size={16} /><span dir="auto">{action.label}</span>{action.shortcut && <kbd dir="ltr">{action.shortcut}</kbd>}
        </button>
      </li>)}</ul>
      {!filtered.length && <p className={s.hint}>{text.none}</p>}
    </div>
  </Dialog>;
}

export type DockRun = { id: string; title: string; snapshot: RunSnapshot };
export function RunDock({ runs, language, t, onClose, onOpenTask, onAnswer }: {
  runs: DockRun[]; language: Language; t: Strings; onClose: () => void;
  onOpenTask: (id: string) => void; onAnswer: (id: string, requestId: string, answer: string) => void;
}) {
  const text = desktopText(language);
  const [selected, setSelected] = useState<string | null>(null);
  const task = runs.find((run) => run.id === selected) ?? runs[0];
  const status = task?.snapshot;
  return <Dialog open title={text.dock} onClose={onClose} size="lg">
    {!task || !status ? <p className={s.hint}>{text.emptyDock}</p> : <div className={s.split}>
      <ul className={s.list}>{runs.map((run) => <li key={run.id}>
        <button type="button" aria-pressed={task.id === run.id} onClick={() => setSelected(run.id)}>
          <span className={s.dockIcon} data-state={run.snapshot.kind}>
            <Icon name={run.snapshot.kind === "done" ? "check" : run.snapshot.kind === "running" ? "repeat" : "info"} size={16} />
          </span>
          <span><bdi>{run.title}</bdi><small>{text[run.snapshot.kind]}</small></span>
        </button>
      </li>)}</ul>
      <div className={s.dockBody}>
        <strong dir="auto">{task.title}</strong>
        {status.kind === "question" ? <QuestionCard key={status.event.requestId} t={t} question={status.event.question} options={status.event.options}
          onAnswer={(answer) => onAnswer(task.id, status.event.requestId, answer)} />
          : <p className={s.hint} dir="auto">{"text" in status ? status.text || text[status.kind] : text[status.kind]}</p>}
        <Button variant="secondary" size="sm" iconEnd="arrowRight" onClick={() => { onClose(); onOpenTask(task.id); }}>{text.openChat}</Button>
      </div>
    </div>}
  </Dialog>;
}

function readScratch(key: string) {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}

export function Scratchpad({ taskId, language, onDraft }: { taskId: string; language: Language; onDraft: (text: string) => void }) {
  const t = desktopText(language);
  const key = `encelium.scratchpad.${taskId}`;
  const [text, setText] = useState(() => readScratch(key));
  return <div className={s.note}>
    <label>{t.note}<textarea rows={7} maxLength={6000} dir="auto" value={text} onChange={(event) => {
      const next = event.target.value;
      setText(next);
      try { if (next) localStorage.setItem(key, next); else localStorage.removeItem(key); } catch { /* private browsing */ }
    }} /></label>
    <Button size="sm" variant="secondary" icon="pencil" disabled={!text.trim()} onClick={() => onDraft(text.trim())}>{t.addDraft}</Button>
    <p className={s.hint}>{t.noteHint}</p>
  </div>;
}

export type FileTrailEntry = FileChange & { turn: number };
export function RewindFilmstrip({ items, selected, restoreLabel, running, onSelect, onRestore, onContextMenu }: {
  items: RewindItem[]; selected?: string; restoreLabel: string; running: boolean;
  onSelect: (item: RewindItem) => void; onRestore: (id: string) => void;
  onContextMenu: (event: MouseEvent<HTMLLIElement>, item: RewindItem) => void;
}) {
  const current = items.find((item) => item.id === selected) ?? items[0];
  return <div className={s.rewind}>
    <ol className={s.film}>
      {items.map((item) => <li key={item.id} onContextMenu={(event) => onContextMenu(event, item)}>
        <button type="button" aria-pressed={item.id === current?.id} onClick={() => onSelect(item)}>
          <span className={s.frame} aria-hidden="true"><Icon name={item.current ? "check" : "rewind"} size={17} /></span>
          <bdi>{item.label}</bdi>{item.time && <small>{item.time}</small>}
        </button>
      </li>)}
    </ol>
    {!!current && !current.current && <Button variant="secondary" size="sm" icon="rewind" disabled={running} onClick={() => onRestore(current.id)}>{restoreLabel}</Button>}
  </div>;
}

export function FileTrail({ entries, language, onOpen }: { entries: FileTrailEntry[]; language: Language; onOpen: (file: string) => void }) {
  const t = desktopText(language);
  const [selected, setSelected] = useState<string | null>(null);
  const files = Array.from(new Set(entries.map((entry) => entry.to ?? entry.path)));
  const file = selected && files.includes(selected) ? selected : files.at(-1);
  if (!file) return <p className={s.hint}>{t.emptyTrail}</p>;
  const history = entries.filter((entry) => entry.path === file || entry.to === file).reverse();
  const canOpen = history[0]?.change !== "deleted";
  return <div className={s.trail}>
    <label>{t.fileTrail}<select value={file} dir="auto" onChange={(event) => setSelected(event.target.value)}>
      {files.map((file) => <option key={file}>{file}</option>)}
    </select></label>
    <ol>{history.map((entry, index) => <li key={index}>
      <span aria-hidden="true" /><div><strong>{t[entry.change]}</strong>
        <small>{t.turn.replace("{n}", String(entry.turn))}</small>{entry.to && <small dir="auto">{entry.path} → {entry.to}</small>}</div>
    </li>)}</ol>
    {canOpen && <Button size="sm" variant="secondary" icon="file" onClick={() => onOpen(file)}>{t.openFile}</Button>}
  </div>;
}
