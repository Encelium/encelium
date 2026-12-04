import { useEffect, useState } from "react";
import { Button, Icon, Segmented } from "@encelium/ui";
import { bridge, type Language, type StoredEvent } from "./bridge";
import type { RequestScope } from "./agent/types";
import type { RunSnapshot } from "./agent/electron";
import s from "./TaskContext.module.css";

const en = {
  request: "Request mode", ask: "Ask a question", work: "Work in a folder",
  askHint: "Answers in chat using the conversation. File tools and commands are off.",
  workHint: "Uses project tools. Keep what you want edited in the project folder.",
  newFolder: "New project folder", chooseFolder: "Choose a folder", folder: "Project folder", openFolder: "Open folder",
  continue: "Continue where you left off", openChat: "Open chat", help: "Help", tryDemo: "Practice with a sample project",
  waiting: "Needs your answer", approval: "Needs your approval", ready: "Ready to review",
  working: "Working", finished: "Finished", stopped: "Needs attention", saved: "Saved chat",
  project: "Project", projectIntro: "Your folder and the next action will appear here while the task runs.",
  deliverables: "View deliverables", noFiles: "Deliverables appear here when the project has files.",
};
const ar: typeof en = {
  request: "وضع الطلب", ask: "اطرح سؤالًا", work: "اعمل في مجلد",
  askHint: "يجيب في المحادثة اعتمادًا على سياقها. أدوات الملفات والأوامر غير متاحة.",
  workHint: "يستخدم أدوات المشروع. ضع الملفات التي تريد تعديلها في مجلد المشروع.",
  newFolder: "مجلد مشروع جديد", chooseFolder: "اختر مجلدًا", folder: "مجلد المشروع", openFolder: "فتح المجلد",
  continue: "تابع من حيث توقفت", openChat: "فتح المحادثة", help: "مساعدة", tryDemo: "تدرّب على مشروع تجريبي",
  waiting: "بانتظار إجابتك", approval: "بانتظار موافقتك", ready: "جاهز للمراجعة",
  working: "قيد العمل", finished: "اكتمل", stopped: "يحتاج إلى انتباهك", saved: "محادثة محفوظة",
  project: "المشروع", projectIntro: "سيظهر المجلد والإجراء التالي هنا أثناء العمل.",
  deliverables: "عرض النتائج", noFiles: "ستظهر النتائج هنا عندما يحتوي المشروع على ملفات.",
};
export const taskContextText = (language: Language) => language === "ar" ? ar : en;

export function FolderSummary({ language, folder, onClick, label }: { language: Language; folder?: string; onClick?: () => void; label?: string }) {
  const t = taskContextText(language);
  const name = folder?.split(/[\\/]/).filter(Boolean).at(-1) || t.newFolder;
  const contents = <><Icon name="folder" size={15} /><bdi>{name}</bdi></>;
  return onClick
    ? <button type="button" className={s.folder} title={folder || label} aria-label={label ? `${label}: ${name}` : name} onClick={onClick}>{contents}</button>
    : <span className={s.folder} title={folder}>{contents}</span>;
}

export function RequestMode({ language, scope, onChange, folder, onFolder, folderLabel }: {
  language: Language; scope: RequestScope; onChange: (scope: RequestScope) => void;
  folder?: string; onFolder?: () => void; folderLabel?: string;
}) {
  const t = taskContextText(language);
  return <div className={s.scope}>
    <div className={s.scopeRow}>
      <Segmented ariaLabel={t.request} value={scope} onChange={onChange}
        options={[{ value: "ask", label: t.ask }, { value: "work", label: t.work }]} />
      {scope === "work" && <FolderSummary language={language} folder={folder} onClick={onFolder} label={folderLabel} />}
    </div>
    <small>{scope === "ask" ? t.askHint : t.workHint}</small>
  </div>;
}

type ResumeTask = { id: string; title: string; folder?: string; snapshot?: RunSnapshot };
function describe(events: StoredEvent[], t: typeof en) {
  const start = events.map((event) => event.type).lastIndexOf("user");
  const latest = events.slice(Math.max(0, start));
  const last = latest[latest.length - 1];
  if (last?.type === "error") return { label: t.stopped, detail: last.message };
  if (last?.type === "question") return { label: t.stopped, detail: last.question };
  if (last?.type === "permission") return { label: t.stopped, detail: last.title };
  const artifact = [...latest].reverse().find((event) => event.type === "activity" && !!event.file);
  if (artifact?.type === "activity" && artifact.file) return { label: t.finished, detail: artifact.file.to ?? artifact.file.path };
  const answer = [...latest].reverse().find((event) => event.type === "message");
  return answer?.type === "message" ? { label: t.finished, detail: answer.text.split(/\n[ \t>*_]*NEXT\s*[:：]/)[0]?.trim() } : { label: t.saved, detail: "" };
}

export function ContinueTask({ task, language, onOpen }: { task: ResumeTask; language: Language; onOpen: () => void }) {
  const { id, snapshot, title, folder } = task;
  const t = taskContextText(language);
  const [saved, setSaved] = useState<{ id: string; events: StoredEvent[] } | null>(null);
  const [hasReview, setHasReview] = useState(false);
  const phase = snapshot?.kind;
  useEffect(() => {
    let live = true;
    setHasReview(false);
    bridge.tasks?.events({ taskId: id }).then((events) => { if (live) setSaved({ id, events }); }).catch(() => {});
    bridge.agent?.review({ taskId: id }).then((proposal) => { if (live) setHasReview(!!proposal); }).catch(() => {});
    return () => { live = false; };
  }, [id, phase]);
  const past = describe(saved?.id === id ? saved.events : [], t);
  const state = hasReview ? { label: t.ready, detail: "" }
    : snapshot?.kind === "question" ? { label: t.waiting, detail: snapshot.event.question }
    : snapshot?.kind === "permission" ? { label: t.approval, detail: "" }
    : snapshot?.kind === "running" ? { label: t.working, detail: snapshot.text }
    : snapshot?.kind === "error" ? { label: t.stopped, detail: snapshot.text } : past;
  return <section className={s.resume} aria-label={t.continue}>
    <div className={s.resumeIcon}><Icon name="folder" size={20} /></div>
    <div className={s.resumeBody}>
      <p className={s.eyebrow}>{t.continue}</p>
      <div className={s.resumeTitle}><strong dir="auto">{title}</strong><span>{state.label}</span></div>
      {folder && <small dir="auto">{folder.split(/[\\/]/).filter(Boolean).at(-1)}</small>}
      {state.detail && <p className={s.detail} dir="auto">{state.detail}</p>}
    </div>
    <Button variant="secondary" size="sm" iconEnd="arrowRight" onClick={onOpen}>{t.openChat}</Button>
  </section>;
}
