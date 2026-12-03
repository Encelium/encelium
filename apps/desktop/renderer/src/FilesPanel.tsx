import { useEffect, useState } from "react";
import { Button, Icon, type MenuItem } from "@encelium/ui";
import { bridge, type FileView, type Language, type TaskFile } from "./bridge";
import { copyText, useContextMenu } from "./ContextMenu";
import { HandoffDialog } from "./ProjectTools";
import { projectToolsText } from "./projectToolsText";
import type { Strings } from "./i18n";
import s from "./FilesPanel.module.css";

const IMAGE = /\.(png|jpe?g|gif|webp|svg|ico)$/i;

function sizeText(bytes: number, t: Strings) {
  if (bytes < 1024) return `${bytes} ${t.files.bytes}`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

/** The task folder's files, and a read-only look inside one. Never runs anything. */
export function FilesPanel({ t, taskId, version, onNotice, openRequest, language = "en", onPreview }: { t: Strings; taskId: string; version: number; onNotice: (message: string) => void; openRequest?: { path: string; n: number } | null; language?: Language; onPreview?: (page: string) => void }) {
  const tasks = bridge.tasks;
  const openMenu = useContextMenu();
  const ar = language === "ar";
  const toolsText = projectToolsText(language);
  const [handoff, setHandoff] = useState(false);
  const groups = [
    { label: ar ? "صفحات الويب" : "Web pages", matches: (file: string) => /\.html?$/i.test(file) },
    { label: ar ? "الصور" : "Images", matches: (file: string) => IMAGE.test(file) },
    { label: ar ? "المستندات والبيانات" : "Documents and data", matches: (file: string) => /\.(pdf|docx?|xlsx?|csv|txt|md|json|pptx?)$/i.test(file) },
    { label: ar ? "ملفات مضغوطة" : "Archives", matches: (file: string) => /\.(zip|7z|rar|tar|gz)$/i.test(file) },
  ];
  const buckets = [...groups.map(({ label }) => ({ label, items: [] as TaskFile[] })), { label: ar ? "ملفات أخرى" : "Other files", items: [] as TaskFile[] }];
  const [zipping, setZipping] = useState(false);
  const saveZip = async () => {
    if (!tasks || zipping) return;
    setZipping(true);
    const result = await tasks.saveZip({ taskId });
    setZipping(false);
    if (result.ok) onNotice(t.files.zipSaved.replace("{count}", String(result.count)));
    else if (result.reason !== "canceled") onNotice(t.files.zipErrors[result.reason]);
  };
  const [files, setFiles] = useState<TaskFile[] | null>(null);
  for (const file of files ?? []) {
    const index = groups.findIndex((group) => group.matches(file.path));
    buckets[index === -1 ? groups.length : index]!.items.push(file);
  }
  const exportFile = async (file: string) => {
    if (!tasks) return;
    const result = await tasks.exportFile({ taskId, path: file }).catch(() => "failed");
    if (result === "saved") onNotice(ar ? "تم تصدير الملف." : "File exported.");
    if (result === "failed") onNotice(ar ? "تعذّر تصدير الملف." : "Couldn’t export the file.");
  };
  const [open, setOpen] = useState<string | null>(openRequest?.path ?? null);
  const [view, setView] = useState<FileView | null>(null);
  useEffect(() => { if (openRequest) setOpen(openRequest.path); }, [openRequest]);

  useEffect(() => {
    if (!tasks) return;
    let live = true;
    tasks.listFiles({ taskId }).then((list) => { if (live) setFiles(list); });
    return () => { live = false; };
  }, [tasks, taskId, version]);

  useEffect(() => {
    if (!tasks || !open) { setView(null); return; }
    let live = true;
    tasks.readFile({ taskId, path: open }).then((v) => { if (live) setView(v); });
    return () => { live = false; };
  }, [tasks, taskId, open, version]);

  if (!tasks) return null;

  const openFile = (file: string) => {
    if (/\.html?$/i.test(file) && onPreview) onPreview(file);
    else setOpen(file);
  };
  const fileActions = (file: string): MenuItem[] => [
    { label: t.context.exportFile, icon: "download", onSelect: () => void exportFile(file) },
    { label: t.files.showInFolder, icon: "folder", onSelect: () => tasks.showFile({ taskId, path: file }) },
    { label: t.context.copyPath, icon: "copy", onSelect: () => { void copyText(file).catch(() => {}); } },
  ];

  if (open) {
    return (
      <div className={s.viewer} onContextMenu={(event) => openMenu(event, t.context.openFile, [
        { label: t.files.back, icon: "arrowRight", onSelect: () => setOpen(null) },
        ...fileActions(open),
      ])}>
        <div className={s.bar}>
          <Button variant="ghost" size="sm" icon="arrowRight" className={s.back} onClick={() => setOpen(null)}>{t.files.back}</Button>
          <span className={s.name} dir="ltr" title={open}>{open}</span>
          <Button variant="ghost" size="sm" icon="download" onClick={() => void exportFile(open)}>{ar ? "تصدير" : "Export"}</Button>
          <Button variant="ghost" size="sm" icon="folder" onClick={() => tasks.showFile({ taskId, path: open })}>{t.files.showInFolder}</Button>
        </div>
        <div className={s.content}>
          {!view ? null
            : view.kind === "text" ? <pre className={s.code} dir="ltr">{view.text}</pre>
            : view.kind === "image" ? <img className={s.image} src={`encelium-preview://${taskId}/${open.split("/").map(encodeURIComponent).join("/")}`} alt={open} />
            : <p className={s.message}>{view.kind === "missing" ? t.files.missing : view.kind === "large" ? t.files.tooLarge : t.files.binary}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className={s.list} onContextMenu={(event) => openMenu(event, t.files.filesWord, [
      { label: t.files.openFolder, icon: "folder", onSelect: () => tasks.openFolder({ taskId }) },
      ...(files?.length ? [{ label: toolsText.handoff, icon: "download" as const, onSelect: () => setHandoff(true) }] : []),
      ...(files?.length && !zipping ? [{ label: t.files.saveZip, icon: "download" as const, onSelect: saveZip }] : []),
    ])}>
      <div className={s.bar}>
        <span className={s.count}>{files ? `${files.length} ${files.length === 1 ? t.files.file : t.files.filesWord}` : ""}</span>
        <span className={s.barActions}>
          {!!files?.length && <Button variant="ghost" size="sm" onClick={() => setHandoff(true)}>{toolsText.handoff}</Button>}
          {!!files?.length && <Button variant="ghost" size="sm" icon="download" onClick={saveZip} disabled={zipping}>{zipping ? t.files.zipping : t.files.saveZip}</Button>}
          <Button variant="ghost" size="sm" icon="folder" onClick={() => tasks.openFolder({ taskId })}>{t.files.openFolder}</Button>
        </span>
      </div>
      {files && files.length === 0 ? (
        <div className={s.empty}>
          <span className={s.emptyIcon}><Icon name="folder" size={24} /></span>
          <p>{t.files.empty}</p>
        </div>
      ) : (
        buckets.filter((group) => group.items.length).map((group) => <section key={group.label}>
        <h3 className={s.groupTitle}>{group.label}</h3>
        <ul className={s.items}>
          {group.items.map((f) => {
            const slash = f.path.lastIndexOf("/");
            return (
              <li key={f.path} className={s.deliverable} onContextMenu={(event) => openMenu(event, t.context.openFile, [
                { label: t.context.openFile, icon: "file", onSelect: () => openFile(f.path) },
                ...fileActions(f.path),
              ])}>
                <button type="button" className={s.item} onClick={() => openFile(f.path)}>
                  <Icon name={IMAGE.test(f.path) ? "image" : "file"} size={16} />
                  <span className={s.path} dir="ltr">
                    {slash > 0 && <span className={s.dir}>{f.path.slice(0, slash + 1)}</span>}
                    {f.path.slice(slash + 1)}
                  </span>
                  <span className={s.size}>{sizeText(f.size, t)}</span>
                </button>
                <Button size="sm" variant="ghost" icon="download" onClick={() => void exportFile(f.path)}>{ar ? "تصدير" : "Export"}</Button>
              </li>
            );
          })}
        </ul>
        </section>)
      )}
      {handoff && files && <HandoffDialog taskId={taskId} files={files} language={language} onClose={() => setHandoff(false)}
        onSaved={(count) => { setHandoff(false); onNotice(t.files.zipSaved.replace("{count}", String(count))); }} />}
    </div>
  );
}
