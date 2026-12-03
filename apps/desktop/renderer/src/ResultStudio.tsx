import { useEffect, useState } from "react";
import { Button, Dialog, Icon } from "@encelium/ui";
import { bridge, type Language, type TaskFile, type TaskSummary } from "./bridge";
import { useContextMenu } from "./ContextMenu";
import { strings } from "./i18n";
import s from "./ResultStudio.module.css";

export const variantPages = ["variants/a/index.html", "variants/b/index.html"] as const;
export const previewUrl = (id: string, file: string) => `encelium-preview://${id}/${file.split("/").map(encodeURIComponent).join("/")}`;
export const variantRequest = (language: Language) => language === "ar"
  ? "أنشئ تصميمين مختلفين للفكرة التي سأصفها. احفظ صفحتين مستقلتين في variants/a/index.html وvariants/b/index.html. لا تستبدل صفحتي الحالية. الفكرة: "
  : "Create two distinct designs for the idea below. Save each as a standalone HTML page at variants/a/index.html and variants/b/index.html. Preserve my current page. My idea: ";

function Thumbnail({ taskId, file, title }: { taskId: string; file: string; title: string }) {
  return <iframe className={s.thumbnail} title={title} src={previewUrl(taskId, file) + "?thumbnail=1"} sandbox="" referrerPolicy="no-referrer" tabIndex={-1} />;
}

export function ResultsGallery({ language, onOpen }: { language: Language; onOpen: (id: string) => void }) {
  const ar = language === "ar";
  const t = strings[language];
  const openMenu = useContextMenu();
  const [results, setResults] = useState<{ task: TaskSummary; page: string | null; files: TaskFile[] }[]>([]);
  useEffect(() => {
    const tasks = bridge.tasks;
    if (!tasks) return;
    let live = true;
    async function refresh() {
      if (!tasks) return;
      const recent = (await tasks.list()).slice(0, 8);
      const candidates = await Promise.all(recent.map(async (task) => {
        try {
          const [page, files] = await Promise.all([tasks.findPreview({ taskId: task.id }), tasks.listFiles({ taskId: task.id })]);
          return { task, page, files };
        } catch { return { task, page: null, files: [] }; }
      }));
      if (live) setResults(candidates.filter((entry) => entry.files.length || entry.page).slice(0, 3));
    }
    void refresh().catch(() => {});
    const off = tasks.onFilesChanged(() => { void refresh().catch(() => {}); });
    return () => { live = false; off(); };
  }, []);
  if (!results.length) return null;
  return <section>
    <h2 className={s.heading}>{ar ? "نتائجك الأخيرة" : "Recent results"}</h2>
    <div className={s.gallery}>
      {results.map(({ task, page, files }) => {
        const picture = files.find((file) => /\.(png|jpe?g|webp|gif)$/i.test(file.path));
        return <article className={s.result} key={task.id} onContextMenu={(event) => openMenu(event, task.title, [
          { label: t.context.openChat, icon: "arrowRight", onSelect: () => onOpen(task.id) },
          { label: t.openFolder, icon: "folder", onSelect: () => bridge.tasks?.openFolder({ taskId: task.id }) },
          ...(page ? [{ label: t.work.openInBrowser, icon: "browser" as const, onSelect: () => bridge.tasks?.openPreview({ taskId: task.id, page }) }] : []),
        ])}>
          <div className={s.cover} aria-hidden="true">
            {page ? <Thumbnail taskId={task.id} file={page} title={task.title} />
              : picture ? <img alt="" src={previewUrl(task.id, picture.path)} loading="lazy" />
                : <ul>{files.slice(0, 3).map((file) => <li key={file.path}><Icon name="file" size={14} /> <bdi>{file.path.split("/").at(-1)}</bdi></li>)}</ul>}
          </div>
          <button type="button" className={s.resultTitle} onClick={() => onOpen(task.id)}><bdi>{task.title}</bdi><Icon name="arrowRight" size={16} /></button>
        </article>;
      })}
    </div>
  </section>;
}

export function FirstProject({ language, onStart }: { language: Language; onStart: (request: string) => void }) {
  const ar = language === "ar";
  const example = ar ? "مخبز سنبلة" : "Sweet Crumb Bakery";
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<{ name: string; berry: boolean }[]>([]);
  const current = edits.at(-1) ?? { name: example, berry: false };
  return <>
    <button type="button" className={s.firstProject} onClick={() => setOpen(true)}>
      <span className={s.sampleMark}><Icon name="browser" size={20} /></span>
      <span><strong>{ar ? "جرّب مشروعًا في دقيقة" : "Try a project in one minute"}</strong><span>{ar ? "عدّل صفحة مخبز وجرّب التراجع." : "Edit a bakery page and see how undo works."}</span></span>
      <Icon name="arrowRight" size={18} />
    </button>
    <Dialog open={open} onClose={() => setOpen(false)} title={ar ? "مشروعك الأول" : "Your first project"} size="lg">
      <div className={s.demo}>
        <div className={`${s.bakery} ${current.berry ? s.berry : ""}`}>
          <span>{ar ? "مخبوزات طازجة كل صباح" : "Fresh from the oven every morning"}</span>
          <h2 dir="auto">{current.name || example}</h2>
          <div className={s.menu}>{(ar ? ["خبز", "كرواسون", "تارت"] : ["Sourdough", "Croissant", "Fruit tart"]).map((name) => <span key={name}>{name}</span>)}</div>
        </div>
        <label className={s.sampleInput}>{ar ? "اسم المخبز" : "Bakery name"}
          <input dir="auto" maxLength={80} value={current.name} onChange={(event) => setEdits([...edits, { ...current, name: event.target.value }])} />
        </label>
        <div className={s.buttons}>
          <Button variant="secondary" onClick={() => setEdits([...edits, { ...current, berry: !current.berry }])}>{ar ? "غيّر اللون" : "Change color"}</Button>
          <Button variant="ghost" disabled={!edits.length} onClick={() => setEdits(edits.slice(0, -1))}>{ar ? "تراجع" : "Undo last edit"}</Button>
          <Button variant="primary" onClick={() => {
            setOpen(false);
            const colors = current.berry ? (ar ? "توتية" : "berry") : (ar ? "ذهبية" : "golden");
            onStart(ar ? `أنشئ صفحة ويب لمخبز باسم «${current.name || example}» بألوان ${colors}.` : `Build a one-page bakery website called “${current.name || example}” with a ${colors} palette.`);
          }}>{ar ? "استخدم هذا المثال" : "Use this example"}</Button>
        </div>
      </div>
    </Dialog>
  </>;
}

export function VariantsDialog({ taskId, language, version, open, onClose, onChoose }: {
  taskId: string; language: Language; version: number; open: boolean;
  onClose: () => void; onChoose: (page: typeof variantPages[number]) => void;
}) {
  const ar = language === "ar";
  return <Dialog open={open} onClose={onClose} title={ar ? "قارن التصميمين" : "Compare two designs"} size="lg">
    <div className={s.variants}>
      {variantPages.map((file, index) => {
        const title = ar ? (index ? "التصميم ب" : "التصميم أ") : `Design ${index ? "B" : "A"}`;
        return <section className={s.variant} key={file}>
          <h3>{title}</h3>
          <Thumbnail key={version} taskId={taskId} file={file} title={title} />
          <Button onClick={() => { onChoose(file); onClose(); }}>{ar ? "اختر هذا التصميم" : `Keep design ${index ? "B" : "A"}`}</Button>
        </section>;
      })}
    </div>
  </Dialog>;
}
