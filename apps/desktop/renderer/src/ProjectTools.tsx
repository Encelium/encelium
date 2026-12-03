import { useState } from "react";
import { Button, Checkbox, Dialog, Icon } from "@encelium/ui";
import { bridge, type Language, type ProjectBrief, type ReviewProposal, type ReviewResult, type TaskFile } from "./bridge";
import { projectToolsText } from "./projectToolsText";
import s from "./ProjectTools.module.css";

export function ReviewDialog({ taskId, proposal, language, onClose, onFinished }: {
  taskId: string; proposal: ReviewProposal; language: Language; onClose: () => void; onFinished: (result: ReviewResult) => void;
}) {
  const t = projectToolsText(language);
  const [chosen, setChosen] = useState(() => proposal.files.filter((file) => file.after !== null).map((file) => file.path));
  const [selected, setSelected] = useState(proposal.files[0]?.path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = proposal.files.find((entry) => entry.path === selected);
  const finish = async (discard: boolean) => {
    if (!bridge.agent || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await bridge.agent.finishReview({ taskId, id: proposal.id, selected: chosen, discard, language });
      onFinished(result);
    } catch { setError(t.failed); }
    finally { setBusy(false); }
  };

  return <Dialog open title={t.review} size="lg" onClose={() => { if (!busy) onClose(); }} actions={<>
    <Button variant="ghost" disabled={busy} onClick={() => void finish(true)}>{t.discard}</Button>
    <Button variant="secondary" disabled={busy} onClick={onClose}>{t.cancel}</Button>
    <Button variant="primary" disabled={busy || !chosen.length} onClick={() => void finish(false)}>{t.apply} ({chosen.length})</Button>
  </>}>
    <p className={s.hint}>{t.reviewHint}</p>
    <ul className={s.files}>
      {proposal.files.map((entry) => <li key={entry.path}>
        <Checkbox aria-label={entry.path} checked={chosen.includes(entry.path)} disabled={busy}
          onChange={(event) => setChosen((list) => event.target.checked ? [...list, entry.path] : list.filter((name) => name !== entry.path))} />
        <button type="button" aria-pressed={entry.path === selected} className={s.fileButton} onClick={() => setSelected(entry.path)}>
          <bdi>{entry.path}</bdi>
          <span>{entry.before === null ? t.newFile : entry.after === null ? t.deletion : t.modified}</span>
        </button>
      </li>)}
    </ul>
    {file && <TextChanges before={file.before} after={file.after} labels={t} />}
    {error && <p role="alert" className={s.error}>{error}</p>}
  </Dialog>;
}

function TextChanges({ before, after, labels }: { before: string | null; after: string | null; labels: ReturnType<typeof projectToolsText> }) {
  const old = before?.split("\n") ?? [];
  const next = after?.split("\n") ?? [];
  let start = 0;
  let end = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  while (end < old.length - start && end < next.length - start && old[old.length - end - 1] === next[next.length - end - 1]) end++;
  return <div className={s.changes}>
    <div><h3>{labels.before}</h3><pre dir="ltr" className={s.removed}>{old.slice(start, old.length - end).join("\n") || "—"}</pre></div>
    <div><h3>{labels.after}</h3><pre dir="ltr" className={s.added}>{next.slice(start, next.length - end).join("\n") || "—"}</pre></div>
  </div>;
}

export function BriefDialog({ taskId, initial, language, onClose, onSaved }: {
  taskId: string; initial: ProjectBrief; language: Language; onClose: () => void; onSaved: (brief: ProjectBrief) => void;
}) {
  const t = projectToolsText(language);
  const [brief, setBrief] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (!bridge.tasks || busy) return;
    setBusy(true);
    try { onSaved(await bridge.tasks.saveBrief({ taskId, ...brief })); }
    catch { setError(t.failed); }
    finally { setBusy(false); }
  };
  return <Dialog open title={t.brief} onClose={() => { if (!busy) onClose(); }} actions={<>
    <Button variant="ghost" onClick={onClose} disabled={busy}>{t.cancel}</Button>
    <Button variant="primary" onClick={() => void save()} disabled={busy}>{t.save}</Button>
  </>}>
    <label className={s.field}>{t.briefText}
      <textarea rows={5} maxLength={6000} dir="auto" value={brief.text} onChange={(event) => setBrief((previous) => ({ ...previous, text: event.target.value }))} />
    </label>
    <Checkbox checked={brief.enabled} disabled={!brief.text.trim()} onChange={(event) => setBrief((previous) => ({ ...previous, enabled: event.target.checked }))}>{t.briefEnabled}</Checkbox>
    <p className={s.hint}>{t.briefHint}</p>
    {error && <p role="alert" className={s.error}>{error}</p>}
  </Dialog>;
}

export function HandoffDialog({ taskId, files, language, onClose, onSaved }: {
  taskId: string; files: TaskFile[]; language: Language; onClose: () => void; onSaved: (count: number) => void;
}) {
  const t = projectToolsText(language);
  const [selected, setSelected] = useState<string[]>([]);
  const [guide, setGuide] = useState(true);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (!bridge.tasks || !selected.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await bridge.tasks.saveHandoff({ taskId, language, selected, guide, notes });
      if (result.ok) onSaved(result.count);
      else if (result.reason !== "canceled") setError(result.reason === "empty" ? t.empty : t.failed);
    } catch { setError(t.failed); }
    finally { setBusy(false); }
  };
  return <Dialog open title={t.handoff} size="lg" onClose={() => { if (!busy) onClose(); }} actions={<>
    <Button variant="ghost" disabled={busy} onClick={onClose}>{t.cancel}</Button>
    <Button variant="primary" icon="download" disabled={!selected.length || busy} onClick={() => void save()}>{t.export} ({selected.length})</Button>
  </>}>
    <p className={s.hint}>{t.handoffHint}</p>
    <ul className={s.files}>{files.map((file) => <li key={file.path}>
      <Checkbox checked={selected.includes(file.path)} disabled={busy}
        onChange={(event) => setSelected((list) => event.target.checked ? [...list, file.path] : list.filter((name) => name !== file.path))}>
        <bdi>{file.path}</bdi>
      </Checkbox>
    </li>)}</ul>
    <Checkbox checked={guide} disabled={busy} onChange={(event) => setGuide(event.target.checked)}>{t.guide}</Checkbox>
    <label className={s.field}>{t.notes}<textarea rows={3} maxLength={6000} placeholder={t.notesHint} dir="auto"
      value={notes} disabled={busy} onChange={(event) => setNotes(event.target.value)} /></label>
    {error && <p role="alert" className={s.error}>{error}</p>}
  </Dialog>;
}

export function ChatOutline({ turns, active, language, onJump }: {
  turns: { id: string; text: string }[]; active: string; language: Language; onJump: (id: string) => void;
}) {
  const t = projectToolsText(language);
  if (!turns.length) return <p className={s.hint}>{t.emptyOutline}</p>;
  return <nav aria-label={t.outline}><ol className={s.outline}>
    {turns.map((turn) => <li key={turn.id}>
      <button type="button" aria-current={active === turn.id ? "location" : undefined} onClick={() => onJump(turn.id)}>
        <Icon name="arrowRight" size={14} /><span dir="auto">{turn.text.trim().replace(/\s+/g, " ").slice(0, 100) || t.attachmentTurn}</span>
      </button>
    </li>)}
  </ol></nav>;
}
