import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  BidiText, Button, Composer, Icon, IconButton, isWebSearch, Markdown, Message, PermissionPrompt, PlanCard, Segmented, StatusIcon, Toast,
  type RewindItem,
} from "@encelium/ui";
import { bridge, type Attachment, type Language, type ProjectBrief, type ReviewProposal, type StoredEvent } from "./bridge";
import { useAttachments } from "./useAttachments";
import { VariantsDialog, previewUrl, variantPages, variantRequest } from "./ResultStudio";
import { FilesPanel } from "./FilesPanel";
import { useRememberedNumber } from "./useLayout";
import { Splitter } from "./Splitter";
import { Compare } from "./Compare";
import { CheckToggle, ReviewToggle, useCheckResult, useReviewMode } from "./CheckToggle";
import { QuestionCard } from "./QuestionCard";
import { SmartActions } from "./SmartActions";
import { SignInDialog } from "./SignInDialog";
import { copyText, useContextMenu } from "./ContextMenu";
import { BriefDialog, ChatOutline, ReviewDialog } from "./ProjectTools";
import { projectToolsText } from "./projectToolsText";
import { desktopText, FileTrail, RewindFilmstrip, Scratchpad, type FileTrailEntry } from "./DesktopTools";
import type { Strings } from "./i18n";
import type { AgentEngine, AgentEvent, AgentRun, RequestScope } from "./agent/types";
import { FolderSummary, RequestMode, taskContextText } from "./TaskContext";
import s from "./Work.module.css";

type PermissionEvent = Extract<AgentEvent, { type: "permission" }>;
const approvalTone = (event: PermissionEvent) => event.level === "risky" ? "careful" : event.level;
type PlanEvent = Extract<AgentEvent, { type: "plan" }>;

type Item =
  | { kind: "user"; id: string; text: string; scope?: RequestScope; attachments?: string[]; pointed?: string; quote?: string; edited?: boolean }
  | { kind: "assistant"; id: string; text: string }
  | { kind: "plan"; id: string; plan: PlanEvent }
  | { kind: "activity"; id: string; text: string }
  | { kind: "permission"; id: string; event: PermissionEvent; answer?: boolean; remember?: boolean }
  | { kind: "error"; id: string; message: string; suggestion?: string; details?: string }
  | { kind: "suggestions"; id: string; items: string[] }
  | { kind: "question"; id: string; requestId: string; question: string; options: string[]; answer?: string };

interface Checkpoint { id: string; label: string; at: number }
interface Status { phase: "thinking" | "working"; text: string }

export type DesktopPanel = "project" | "preview" | "files" | "rewind" | "outline" | "scratch" | "trail";

export interface WorkProps {
  t: Strings;
  taskId: string;
  /** A new task: start with this request. Leave out to re-open a saved task. */
  prompt?: string;
  /** New task only: work in this folder instead of a new one. */
  folder?: string;
  /** New task only: files attached to the first request. */
  attachments?: Attachment[];
  /** New task only: a folder name to use (from a recipe). */
  folderName?: string;
  initialScope?: RequestScope;
  language: Language;
  engine: AgentEngine;
  /** How much the agent explains (from Settings). */
  detail?: "full" | "short";
  modelLabel?: string;
  onOpenModel?: () => void;
  panelRequest?: { tab: DesktopPanel; serial: number } | null;
  /** The right panel: docked beside the chat, or slid over it in small windows. */
  panel?: { open: boolean; mode: "docked" | "overlay"; onClose: () => void; onOpen: () => void };
}

function ActivityLine({ t, text, details }: { t: Strings; text: string; details?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.activity}>
      <div className={s.activityRow}>
        <span className={s.activityIcon}><Icon name="check" size={14} strokeWidth={2.6} /></span>
        <span className={s.activityText} dir="auto">{text}</span>
        {details && (
          <button type="button" className={s.detailsToggle} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? t.work.hideDetails : t.work.showDetails}
          </button>
        )}
      </div>
      {details && open && <pre className={s.code} dir="ltr">{details}</pre>}
    </div>
  );
}

/**
 * A picture sent with a request, shown from its copy in the task folder. Right after sending,
 * the copy may not exist yet, so it tries again once; if it still can't, it shows the name.
 */
function SentPicture({ taskId, name }: { taskId: string; name: string }) {
  const [attempt, setAttempt] = useState(0);
  const failed = attempt > 1;
  if (failed) return <li><Icon name="image" size={14} /><span dir="auto">{name}</span></li>;
  return (
    <li className={s.sentPicture}>
      <img
        key={attempt}
        src={`encelium-preview://${taskId}/attachments/${encodeURIComponent(name)}${attempt ? `?retry=${attempt}` : ""}`}
        alt={name}
        title={name}
        onError={() => setTimeout(() => setAttempt((n) => n + 1), attempt ? 0 : 1500)}
      />
    </li>
  );
}

/** What the server said, hidden until asked for (useful when reporting a problem). */
function ErrorDetails({ t, details }: { t: Strings; details: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.errorDetails}>
      <button type="button" className={s.detailsToggle} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? t.work.hideDetails : t.work.showDetails}</button>
      {open && <pre className={s.code} dir="ltr">{details}</pre>}
    </div>
  );
}

function CopyButton({ t, text }: { t: Strings; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await copyText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard unavailable: nothing to do */ }
  };
  return (
    <Button variant="ghost" size="sm" icon={copied ? "check" : "copy"} onClick={copy} aria-live="polite">
      {copied ? t.work.copied : t.work.copy}
    </Button>
  );
}

function MessageEditor({ t, original, replace, disabled, onCancel, onSend }: {
  t: Strings; original: string; replace: boolean; disabled: boolean; onCancel: () => void; onSend: (text: string) => void;
}) {
  const [text, setText] = useState(original);
  const field = useRef<HTMLTextAreaElement>(null);
  const hint = useId();
  const changed = !!text.trim() && text.trim() !== original.trim();
  const send = () => { if (changed && !disabled) onSend(text.trim()); };
  useEffect(() => {
    field.current?.focus();
    field.current?.setSelectionRange(original.length, original.length);
  }, [original]);

  return (
    <form className={s.editMessage} onSubmit={(event) => { event.preventDefault(); send(); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCancel(); }
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); send(); }
      }}>
      <textarea ref={field} value={text} dir="auto" rows={3} aria-label={t.messageEdit.edit} aria-describedby={hint}
        onChange={(event) => setText(event.target.value)} />
      <p id={hint}>{replace ? t.messageEdit.latestHint : t.messageEdit.followUpHint}</p>
      <div className={s.editActions}>
        <Button variant="ghost" size="sm" onClick={onCancel}>{t.cancel}</Button>
        <Button type="submit" variant="primary" size="sm" disabled={!changed || disabled}>{replace ? t.messageEdit.resend : t.messageEdit.followUp}</Button>
      </div>
    </form>
  );
}

export function Work({ t, taskId, prompt, folder, attachments, folderName, initialScope = "work", language, engine, detail = "full", modelLabel, onOpenModel, panelRequest, panel = { open: true, mode: "docked", onClose: () => {}, onOpen: () => {} } }: WorkProps) {
  const openMenu = useContextMenu();
  const toolsText = projectToolsText(language);
  const desk = desktopText(language);
  const context = taskContextText(language);
  const [scope, setScope] = useState<RequestScope>(initialScope);
  const workMode = scope === "work";
  const [projectFolder, setProjectFolder] = useState(folder);
  const [fileCount, setFileCount] = useState(0);
  const [chatWidth, setChatWidth] = useRememberedNumber("encelium.chatWidth", 480);
  const workRef = useRef<HTMLElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  // The first message's run shows no live status text (later messages show it as usual).
  const [quietStatus, setQuietStatus] = useState(false);
  const [running, setRunning] = useState(false);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [inspection, setInspection] = useState<{ id: string; files: string[]; file?: string; before?: string | null; current?: string | null } | null>(null);
  const inspectVersion = async (id: string, file?: string) => {
    const tasks = bridge.tasks;
    if (!tasks?.inspectRewind) return;
    try {
      setInspection({ id, file, ...await tasks.inspectRewind({ taskId, checkpointId: id, file }) });
    } catch {
      setNotice(language === "ar" ? "تعذّر عرض نقطة التراجع." : "Couldn’t inspect this Rewind point.");
    }
  };
  const [tab, setTab] = useState<DesktopPanel>("project");
  const [trail, setTrail] = useState<FileTrailEntry[]>([]);
  useEffect(() => { if (panelRequest) setTab(panelRequest.tab); }, [panelRequest]);
  const [outlineActive, setOutlineActive] = useState("");
  const [quote, setQuote] = useState<string | null>(null);
  const [brief, setBrief] = useState<ProjectBrief>({ text: "", enabled: false });
  const [briefOpen, setBriefOpen] = useState(false);
  const [proposal, setProposal] = useState<ReviewProposal | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewMode, setReviewMode] = useReviewMode();
  const [notice, setNotice] = useState<string | null>(null);
  const refreshReview = useCallback(async () => {
    try { setProposal(await bridge.agent?.review({ taskId }) ?? null); }
    catch { setNotice(projectToolsText(language).failed); }
  }, [language, taskId]);
  useEffect(() => { void refreshReview(); }, [refreshReview]);
  useEffect(() => {
    let live = true;
    bridge.tasks?.getBrief({ taskId }).then((value) => { if (live) setBrief(value); }).catch(() => {});
    return () => { live = false; };
  }, [taskId, running]);
  const openBrief = async () => {
    try {
      const value = await bridge.tasks?.getBrief({ taskId });
      if (value) { setBrief(value); setBriefOpen(true); }
    } catch { setNotice(toolsText.failed); }
  };
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 6000); return () => clearTimeout(timer); }, [notice]); // notices fade on their own
  // The quota wall: when a run fails, ask the gateway if a sign-in bonus is on offer.
  const [offerPerDay, setOfferPerDay] = useState<number | null>(null);
  const [signinOpen, setSigninOpen] = useState(false);
  const checkOffer = useCallback(async () => {
    const usage = await bridge.access?.usage();
    setOfferPerDay(usage?.offer?.signIn ? usage.offer.perDay : null);
  }, []);
  const [page, setPage] = useState<string | null>(null);
  const [hasVariants, setHasVariants] = useState(false);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const [preferredPage, setPreferredPage] = useState<string | null>(() => {
    try { return localStorage.getItem(`encelium-preferred-design:${taskId}`); } catch { return null; }
  });
  const [pageVersion, setPageVersion] = useState(0);
  const [comparing, setComparing] = useState(false);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [check, setCheck] = useCheckResult();
  const [focusRequest, setFocusRequest] = useState(0);
  const [queue, setQueue] = useState<{ text: string; scope: RequestScope }[]>([]);
  // "Point at it": picking a part of the preview, and the part picked for the next message.
  const [picking, setPicking] = useState(false);
  const [pointed, setPointed] = useState<{ tag: string; text: string; path: string } | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [fileToOpen, setFileToOpen] = useState<{ path: string; n: number } | null>(null);
  const pointOfRun = useRef(new Map<number, string>());
  // How much the model has written in this step (thinking included): it moves the progress bar.
  const written = useRef(0);
  const [writtenShown, setWrittenShown] = useState(0);
  const files = useAttachments(t, setNotice);

  const runRef = useRef<AgentRun | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const counter = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const firstRun = useRef(true);
  const alive = useRef(true);
  const pendingLeave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const plans = useRef(new Map<string, PlanEvent>());
  const planTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  /** Apply one event (live or replayed) for run number `n`. */
  const apply = useCallback((e: AgentEvent | StoredEvent, n: number, live = false) => {
    const planId = `plan-${n}`;
    switch (e.type) {
      case "user":
        setItems((prev) => [...prev, { kind: "user", id: `user-${n}`, text: e.text, scope: e.scope, attachments: e.attachments, pointed: e.pointed, quote: e.quote }]);
        break;
      case "user-edited":
        pointOfRun.current.delete(n);
        setItems((prev) => {
          let at = prev.length - 1;
          while (at >= 0 && prev[at]?.kind !== "user") at--;
          const item = prev[at];
          if (!item || item.kind !== "user") return prev;
          return [...prev.slice(0, at), { ...item, text: e.text, scope: e.scope ?? item.scope, edited: true }];
        });
        break;
      case "review-ready":
        if (live) { void refreshReview(); setReviewOpen(true); }
        break;
      case "status":
        setStatus({ phase: e.phase, text: e.text });
        if (e.phase === "working") written.current += 300;
        break;
      case "thinking-delta":
        written.current += e.text.length;
        break;
      case "plan": {
        const show = (plan: PlanEvent) => setItems((prev) =>
          prev.some((i) => i.id === planId)
            ? prev.map((i) => (i.id === planId ? { kind: "plan", id: planId, plan } : i))
            : [...prev, { kind: "plan", id: planId, plan }],
        );
        const before = plans.current.get(planId);
        plans.current.set(planId, e);
        planTimers.current.forEach(clearTimeout);
        planTimers.current = [];
        // Several steps finished at once: tick them off one by one, so progress reads as progress.
        const ticked = live && before ? e.steps.flatMap((st, i) => (st.status === "done" && before.steps[i]?.label === st.label && before.steps[i]?.status !== "done" ? [i] : [])) : [];
        if (ticked.length < 2) { show(e); break; }
        ticked.forEach((_, k) => {
          const last = k === ticked.length - 1;
          const step: PlanEvent = last ? e : {
            ...e,
            steps: e.steps.map((st, i) => {
              const at = ticked.indexOf(i);
              return at > k ? { ...st, status: at === k + 1 ? "active" : before!.steps[i]!.status } : st;
            }),
          };
          planTimers.current.push(setTimeout(() => show(step), k * 450));
        });
        break;
      }
      case "message-delta":
        written.current += e.text.length;
        setItems((prev) => {
          const id = `msg-${n}-${e.id}`;
          return prev.some((i) => i.id === id)
            ? prev.map((i) => (i.id === id && i.kind === "assistant" ? { ...i, text: i.text + e.text } : i))
            : [...prev, { kind: "assistant", id, text: e.text }];
        });
        break;
      case "message":
        setItems((prev) => [...prev, { kind: "assistant", id: `msg-${n}-${prev.length}`, text: e.text }]);
        break;
      case "message-done":
        break;
      case "permission":
        setStatus(null);
        setItems((prev) => [...prev, { kind: "permission", id: `perm-${n}-${e.requestId}`, event: e }]);
        break;
      case "permission-answer":
        setItems((prev) => prev.map((i) => (i.kind === "permission" && i.event.requestId === e.requestId ? { ...i, answer: e.allowed, remember: e.remember } : i)));
        break;
      case "checkpoint":
        pointOfRun.current.set(n, e.id); // "Undo" under that request's answer goes back to here
        setCheckpoints((prev) => [...prev, { id: e.id, label: e.label, at: e.at }]);
        break;
      case "activity": {
        const inside = (file: string) => !/^(?:[a-z]:|[\\/])/i.test(file) && !file.split(/[\\/]/).includes("..");
        const file = e.file;
        if (file && inside(file.path) && (!file.to || inside(file.to))) {
          setTrail((previous) => [...previous, { ...file, turn: n }]);
        }
        break;
      }
      case "restored":
        setCheckpoints((prev) => { const i = prev.findIndex((c) => c.id === e.checkpointId); return i === -1 ? prev : prev.slice(0, i); });
        break;
      case "question":
        setStatus(null);
        setItems((prev) => [...prev, { kind: "question", id: `q-${n}-${e.requestId}`, requestId: e.requestId, question: e.question, options: e.options }]);
        break;
      case "answer":
        setItems((prev) => prev.map((i) => (i.kind === "question" && i.requestId === e.requestId ? { ...i, answer: e.text } : i)));
        break;
      case "retried":
        // "Try again": the error it answers disappears; the same request carries on below.
        setItems((prev) => { const at = prev.map((i) => i.kind).lastIndexOf("error"); return at === -1 ? prev : [...prev.slice(0, at), ...prev.slice(at + 1)]; });
        break;
      case "suggestions":
        // Only the newest set is useful; older ones were answered already.
        setItems((prev) => [...prev.filter((i) => i.kind !== "suggestions"), { kind: "suggestions", id: `next-${n}`, items: e.items }]);
        break;
      case "done":
        setStatus(null);
        setRunning(false);
        // A quiet check-mark line, not a second message (the final message already says it in full).
        setItems((prev) => [...prev, { kind: "activity", id: `done-${n}`, text: e.summary }]);
        break;
      case "error":
        setStatus(null);
        setRunning(false);
        setItems((prev) => [...prev, { kind: "error", id: `err-${n}`, message: e.message, suggestion: e.suggestion, details: "details" in e ? e.details : undefined }]);
        void checkOffer(); // maybe the day's free runs ran out and a sign-in bonus applies
        break;
    }
  }, [refreshReview]);

  const startRun = useCallback((text: string, files?: Attachment[], retry = false, point?: { label: string; context: string }, editLast?: string, quoted?: string, requestScope: RequestScope = scope) => {
    // A retry belongs to the same request: same number, no new message, the error goes away.
    const n = retry || editLast !== undefined ? Math.max(counter.current, 1) : ++counter.current;
    unsubRef.current?.();
    setItems((prev) => prev.filter((i) => i.kind !== "suggestions"));
    if (retry) apply({ type: "retried" }, n);
    else if (editLast === undefined) apply({ type: "user", text, scope: requestScope, attachments: files?.length ? files.map((f) => f.name) : undefined, pointed: point?.label, quote: quoted }, n);
    setRunning(true);
    setStatus(null);
    setQuietStatus(n === 1);
    stuck.current = true;
    const run = engine.start(text, { language, folder: firstRun.current ? folder : undefined, folderName: firstRun.current ? folderName : undefined,
      attachments: files, scope: requestScope, check: requestScope === "work" && check, retry, editLast, review: requestScope === "work" && reviewMode && !files?.length, quote: quoted, pointed: point, detail });
    firstRun.current = false;
    runRef.current = run;
    unsubRef.current = run.onEvent((e) => apply(e, n, true));
  }, [engine, language, folder, folderName, apply, check, detail, reviewMode, scope]);

  // New task: start it. Saved task: show what happened, then wait for a follow-up.
  useEffect(() => {
    // Leaving the screen stops the run, but only on the next tick: React's development mode
    // unmounts and remounts every screen once, and that must not start the task twice.
    const leave = () => {
      pendingLeave.current = setTimeout(() => {
        pendingLeave.current = null;
        alive.current = false;
        // The task keeps working with nobody watching; this screen just stops listening.
        unsubRef.current?.();
        unsubRef.current = null;
        runRef.current = null;
      }, 0);
    };
    if (pendingLeave.current) { // the development-mode remount: carry on as if nothing happened
      clearTimeout(pendingLeave.current);
      pendingLeave.current = null;
      return leave;
    }
    alive.current = true;
    counter.current = 0;
    setItems([]);
    setCheckpoints([]);
    setTrail([]);
    if (prompt !== undefined) {
      startRun(prompt, attachments);
    } else if (bridge.tasks) {
      firstRun.current = false;
      bridge.tasks.events({ taskId }).then((events) => {
        if (!alive.current) return;
        for (const e of events) {
          if (e.type === "user") counter.current++;
          if (e.type === "user" || e.type === "user-edited") setScope(e.scope ?? "work");
          apply(e, Math.max(counter.current, 1));
        }
        // Still working (the chat was left while it ran)? Attach to it and carry on live.
        const live = engine.active?.();
        if (live) {
          runRef.current = live;
          unsubRef.current = live.onEvent((e) => apply(e, Math.max(counter.current, 1), true));
          setRunning(true);
          setQuietStatus(counter.current <= 1);
          setStatus({ phase: "thinking", text: t.work.stillWorking });
          return;
        }
        // A question left unanswered when the app closed can't be answered any more.
        setItems((prev) => prev.map((i) => (i.kind === "permission" && i.answer === undefined ? { ...i, answer: false } : i.kind === "question" && i.answer === undefined ? { ...i, answer: "—" } : i)));
        setStatus(null);
        setRunning(false);
      });
    }
    return leave;
    // The task is fixed for this screen; App re-mounts it for another task.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live preview: find the page, and reload it whenever the task's files change.
  const hadPage = useRef(false);
  useEffect(() => {
    if (!bridge.tasks) return;
    const tasks = bridge.tasks;
    let live = true;
    let revision = 0;
    const refresh = async () => {
      const currentRevision = ++revision;
      const [defaultPage, files] = await Promise.all([tasks.findPreview({ taskId }), tasks.listFiles({ taskId })]);
      if (!live || currentRevision !== revision) return;
      setFileCount(files.length);
      const pages = new Set(files.map((file) => file.path));
      const both = variantPages.every((file) => pages.has(file));
      setHasVariants(both);
      const found = preferredPage && pages.has(preferredPage) && /\.html?$/i.test(preferredPage) ? preferredPage : defaultPage ?? (both ? variantPages[0] : null);
      setPage(found);
      setPageVersion((v) => v + 1);
      if (found && !hadPage.current) setTab((current) => current === "project" || current === "files" ? "preview" : current);
      if (!found) setTab((current) => (current === "preview" ? "project" : current)); // the page went away
      hadPage.current = !!found;
    };
    const update = () => { void refresh().catch(() => {}); };
    update();
    const off = tasks.onFilesChanged((id) => { if (id === taskId) update(); });
    return () => { live = false; off(); };
  }, [taskId, preferredPage, running]);
  useEffect(() => {
    let live = true;
    bridge.tasks?.list().then((tasks) => {
      const path = tasks.find((task) => task.id === taskId)?.folder;
      if (live && path) setProjectFolder(path);
    }).catch(() => {});
    return () => { live = false; };
  }, [taskId, running, fileCount]);

  const answer = (item: Extract<Item, { kind: "permission" }>, allowed: boolean, remember = false) => {
    setItems((prev) => prev.map((i) => (i.id === item.id && i.kind === "permission" ? { ...i, answer: allowed, remember } : i)));
    runRef.current?.respond(item.event.requestId, allowed, remember);
  };

  // Follow new content unless the person scrolled up to read.
  const onScroll = () => {
    const el = listRef.current;
    if (el) stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };
  useEffect(() => {
    const el = listRef.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  }, [items, status]);

  useEffect(() => {
    if (!picking) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow) return; // only our preview
      const data = e.data as { type?: string; tag?: string; text?: string; path?: string };
      if (data?.type === "encelium-pick" && data.tag) {
        setPointed({ tag: data.tag, text: String(data.text ?? ""), path: String(data.path ?? "") });
        setPicking(false);
        setFocusRequest((x) => x + 1);
      } else if (data?.type === "encelium-pick-cancel") setPicking(false);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [picking]);
  const pointLabel = pointed ? `${t.work.partNames[pointed.tag as keyof typeof t.work.partNames] ?? `<${pointed.tag}>`}${pointed.text ? `: “${pointed.text.slice(0, 40)}${pointed.text.length > 40 ? "…" : ""}”` : ""}` : "";
  const pointContext = pointed && page ? `[The person pointed at a part of ${page} in the preview: a <${pointed.tag}> element${pointed.text ? ` with the text "${pointed.text}"` : ""}${pointed.path ? ` (CSS path: ${pointed.path})` : ""}. Their request is about that part.]` : "";

  // Rewind to a point (from the Rewind tab, or "Undo" under an answer).
  const restoreTo = async (id: string) => {
    if (!engine.restore) { setNotice(t.work.rewindSoon); return; }
    if (running) { setNotice(t.work.rewindWhileWorking); return; }
    const result = await engine.restore(id);
    if (!result.ok) { setNotice(result.message); return; }
    // We're back before that point: it and everything after it are replaced by one
    // "before going back" point, which brings the newer work back if needed.
    const undo = result.checkpoint;
    setCheckpoints((prev) => [...prev.slice(0, prev.findIndex((c) => c.id === id)), ...(undo ? [undo] : [])]);
    setNotice(t.work.rewindDone);
  };

  // Requests typed while the agent works wait here, and start one by one when it's done.
  useEffect(() => {
    if (running || reviewOpen || proposal || queue.length === 0) return;
    const last = items[items.length - 1];
    const finishedWell = !!last && (last.kind === "suggestions" || (last.kind === "activity" && last.id.startsWith("done-")));
    if (!finishedWell) return; // after an error or a stop, the queue waits for the person
    const [next, ...rest] = queue;
    setQueue(rest);
    if (next) startRun(next.text, undefined, false, undefined, undefined, undefined, next.scope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, queue, items, reviewOpen, proposal]);

  const latestUser = [...items].reverse().find((i): i is Extract<Item, { kind: "user" }> => i.kind === "user");
  const lastRequest = latestUser?.text;
  const question = running ? [...items].reverse().find((item): item is Extract<Item, { kind: "question" }> => item.kind === "question" && item.answer === undefined) : undefined;
  const questionInPanel = !!question && panel.open && tab === "project";
  const showQuestion = (item: Extract<Item, { kind: "question" }>) => (
    <QuestionCard key={item.id} t={t} question={item.question} options={item.options} answer={item.answer} disabled={!running} onAnswer={(text) => {
      setItems((prev) => prev.map((i) => i.id === item.id && i.kind === "question" ? { ...i, answer: text } : i));
      runRef.current?.answer?.(item.requestId, text);
    }} />
  );

  // Rough progress for the current request, from its plan: done steps count fully, the active one half.
  const plan = running ? items.find((i): i is Extract<Item, { kind: "plan" }> => i.kind === "plan" && i.id === `plan-${counter.current}`)?.plan : undefined;
  const steps = plan?.steps ?? [];
  const doneCount = steps.filter((st) => st.status === "done").length;
  const active = steps.find((st) => st.status === "active");
  // The bar moves with what the model writes (thinking, answers, files): each step fills toward
  // its end and slows down near it, since nobody knows in advance how long the output will be.
  const creep = (scale: number) => 1 - Math.exp(-writtenShown / scale);
  const fraction = !running ? null : steps.length
    ? Math.min(0.97, (doneCount + 0.92 * creep(1500)) / steps.length)
    : 0.6 * creep(3000);
  const stepNumber = Math.min(steps.length, doneCount + 1);
  const waiting = items.some((i) => (i.kind === "question" && i.answer === undefined) || (i.kind === "permission" && i.answer === undefined));
  const progressLabel = !running ? "" : waiting ? t.work.progressWaiting : steps.length
    ? t.work.progressStep.replace("{n}", String(stepNumber)).replace("{total}", String(steps.length)) + (active ? `: ${active.label}` : "")
    : t.work.progressStarting;
  const progressKey = running ? `${fraction ?? "x"}|${progressLabel}` : "";
  useEffect(() => {
    // The same progress under the app's taskbar icon.
    bridge.window?.setProgress(running ? { value: fraction ?? undefined, label: progressLabel } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressKey]);
  useEffect(() => () => { bridge.window?.setProgress(null); }, []);
  // A new step starts its own fill; the written count is sampled a few times a second.
  useEffect(() => { written.current = 0; setWrittenShown(0); }, [doneCount, counter.current]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setWrittenShown(written.current), 300);
    return () => clearInterval(timer);
  }, [running]);
  const timeFormat = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" });
  // Rewind points are "how things were before a change", so none of them is "now":
  // a "Now" entry sits on top, and every point below it can be restored.
  const rewindItems: RewindItem[] = checkpoints.length
    ? [
        { id: "__now", label: t.work.rewindNow, time: "", current: true },
        ...[...checkpoints].reverse().map((c) => ({ id: c.id, label: c.label, time: timeFormat.format(c.at) })),
      ]
    : [];

  return (
    <main
      ref={workRef}
      className={[s.work, !panel.open || panel.mode === "overlay" ? s.chatOnly : ""].filter(Boolean).join(" ")}
      style={{ "--chat-width": `${chatWidth}px` } as React.CSSProperties}
    >
      <section className={s.chat}>
        <div ref={listRef} className={s.list} role="log" aria-live="polite" aria-label={t.work.messages} onScroll={onScroll}
          onContextMenu={(event) => openMenu(event, t.work.messages, [
            ...(items.length ? [{ label: t.context.latest, icon: "arrowRight" as const, onSelect: () => {
              const list = listRef.current;
              if (list) list.scrollTop = list.scrollHeight;
            } }] : []),
            ...(bridge.tasks ? [{ label: t.openFolder, icon: "folder" as const, onSelect: () => bridge.tasks?.openFolder({ taskId }) }] : []),
          ])}>
          {items.map((item, index) => {
            switch (item.kind) {
              case "user": {
                const point = pointOfRun.current.get(Number(item.id.slice(5)));
                const canUndo = point && !running && checkpoints.some((c) => c.id === point);
                const canEdit = !!item.text && !running && !proposal;
                const isEditing = item.id === editingId;
                const replace = item === latestUser && !item.attachments?.length && !item.pointed && !item.quote;
                const edit = () => {
                  if (!canEdit) return;
                  setEditingId(item.id);
                };
                return (
                  <div key={item.id} id={`turn-${item.id}`} tabIndex={-1} className={s.userTurn} onContextMenu={(event) => openMenu(event, t.work.messages, [
                    ...(canEdit && !isEditing ? [{ label: t.messageEdit.edit, icon: "pencil" as const, onSelect: edit }] : []),
                    ...(item.text ? [
                      { label: t.context.copyMessage, icon: "copy" as const, onSelect: () => { void copyText(item.text).catch(() => {}); } },
                      { label: t.context.draft, icon: "pencil" as const, onSelect: () => {
                        setDraft((draft) => draft ? `${draft}\n${item.text}` : item.text);
                        setFocusRequest((n) => n + 1);
                      } },
                    ] : []),
                    ...(canUndo ? [{ label: t.work.undoFromHere, icon: "rewind" as const, onSelect: () => restoreTo(point) }] : []),
                  ])}>
                    {canUndo && (
                        <button type="button" className={s.undoFromHere} onClick={() => restoreTo(point)} title={t.work.undoFromHereHint}>
                          <Icon name="rewind" size={12} />{t.work.undoFromHere}
                        </button>
                    )}
                    {item.quote && <blockquote className={s.sentQuote} dir="auto">{item.quote}</blockquote>}
                    {isEditing ? <MessageEditor key={item.id} t={t} original={item.text} replace={replace} disabled={running}
                      onCancel={() => {
                        setEditingId(null);
                        requestAnimationFrame(() => workRef.current?.querySelector<HTMLButtonElement>(`[data-edit-message="${item.id}"]`)?.focus({ preventScroll: true }));
                      }}
                      onSend={(text) => {
                        if (running || proposal || engine.active?.()) return;
                        setEditingId(null);
                        startRun(text, undefined, false, undefined, replace ? item.text : undefined, undefined, replace ? item.scope ?? "work" : scope);
                      }} /> : (
                      <>
                        {item.text && <Message role="user"><p dir="auto"><BidiText text={item.text} /></p></Message>}
                        {(canEdit || item.edited) && <div className={s.messageTools}>
                          {item.edited && <span>{t.messageEdit.edited}</span>}
                          {canEdit && <button type="button" className={s.editControl} data-edit-message={item.id}
                            aria-label={t.messageEdit.edit} title={t.messageEdit.edit} onClick={edit}><Icon name="pencil" size={14} /></button>}
                        </div>}
                      </>
                    )}
                    {item.pointed && <span className={s.pointedSent} dir="auto"><Icon name="search" size={12} />{item.pointed}</span>}
                    {item.attachments?.length ? (
                      <ul className={s.sentFiles} aria-label={t.attachedFiles}>
                        {item.attachments.map((name) => (
                          /\.(png|jpe?g|gif|webp)$/i.test(name) && bridge.tasks
                            ? <SentPicture key={name} taskId={taskId} name={name} />
                            : <li key={name}><Icon name="file" size={14} /><span dir="auto">{name}</span></li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              }
              case "assistant": {
                // A note made while working (more work follows) is quiet; the final answer is full size.
                const next = items[index + 1];
                const note = !!next && (next.kind === "plan" || next.kind === "permission");
                // The agent's last "NEXT: a | b | c" line becomes the "What next?" buttons; it isn't shown as text.
                const shown = item.text.replace(/(?:^|\n)[ \t>*_]*NEXT\s*[:：][^\n]*\s*$/, "").trimEnd();
                const quoteReply = (node: HTMLElement) => {
                  const selection = window.getSelection();
                  return (selection?.anchorNode && selection.focusNode && node.contains(selection.anchorNode) && node.contains(selection.focusNode)
                    ? selection.toString().trim() || shown : shown).slice(0, 2000);
                };
                const useQuote = (text: string) => { setQuote(text); setFocusRequest((n) => n + 1); };
                return (
                  <div key={item.id} className={s.answer} onContextMenu={(event) => {
                    const quoted = quoteReply(event.currentTarget);
                    openMenu(event, t.work.messages, shown ? [
                      { label: t.context.copyReply, icon: "copy", onSelect: () => { void copyText(shown).catch(() => {}); } },
                      ...(!running && quoted ? [{ label: toolsText.quote, icon: "repeat" as const, onSelect: () => useQuote(quoted) }] : []),
                    ] : []);
                  }}>
                    <Message role="assistant" className={note ? s.note : undefined}><Markdown text={shown} /></Message>
                    {!note && (next || !running) && <div className={s.answerActions}>
                      <CopyButton t={t} text={shown} />
                      {!running && shown && <Button variant="ghost" size="sm" icon="repeat" onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => useQuote(quoteReply(event.currentTarget.closest<HTMLElement>(`.${s.answer}`) ?? event.currentTarget))}>{toolsText.quote}</Button>}
                    </div>}
                  </div>
                );
              }
              case "plan":
                return <PlanCard key={item.id} title={item.plan.title} steps={item.plan.steps} statusLabels={t.work.planStatus} />;
              case "activity":
                // The only line left is the quiet "Finished." marker; per-file and command
                // activity isn't shown in the chat (the Deliverables and Rewind views cover it).
                return <ActivityLine key={item.id} t={t} text={item.text} />;
              case "permission": {
                if (item.answer === undefined) return null;
                const ev = item.event;
                return (
                  <PermissionPrompt
                    key={item.id}
                    level={approvalTone(ev)}
                    levelLabel={t.work.levels[ev.level]}
                    title={ev.title}
                    description={ev.description}
                    details={ev.details}
                    detailsLabels={{ show: t.work.showCommand, hide: t.work.hideCommand }}
                    icon={ev.details ? "terminal" : undefined}
                    actions={
                        <span className={s.answered}>
                          <Icon name={item.answer ? "check" : "close"} size={14} />
                          {item.answer ? (item.remember ? t.work.allowedForTask : t.work.allowed) : t.work.notAllowed}
                        </span>
                    }
                  />
                );
              }
              case "question":
                return questionInPanel && item.id === question.id ? null : showQuestion(item);
              case "suggestions":
                return (
                  <div key={item.id} className={s.nextSteps}>
                    <span className={s.nextLabel}>{t.work.whatNext}</span>
                    <div className={s.nextChips}>
                      {item.items.map((text) => (
                        <button key={text} type="button" className={s.nextChip} dir="auto" disabled={running} onClick={() => { setDraft(text); setFocusRequest((x) => x + 1); }}>
                          {text}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              case "error":
                return (
                  <div key={item.id} className={s.errorBlock} onContextMenu={(event) => openMenu(event, t.work.messages, [
                    { label: t.context.copyMessage, icon: "copy", onSelect: () => { void copyText(item.message).catch(() => {}); } },
                    ...(index === items.length - 1 && !running && lastRequest ? [
                      { label: t.work.tryAgain, icon: "repeat" as const, onSelect: () => startRun(lastRequest, undefined, true) },
                    ] : []),
                  ])}>
                    <Message role="assistant">{item.message}</Message>
                    {item.suggestion && <p className={s.suggestion} dir="auto">{item.suggestion}</p>}
                    {item.details && <ErrorDetails t={t} details={item.details} />}
                    {/* The quota wall: the gateway offers more free runs for signing in. */}
                    {offerPerDay !== null && index === items.length - 1 && !running && (
                      <div className={s.offerCard}>
                        <Icon name="lock" size={16} />
                        <div>
                          <strong>{t.offer.title}</strong>
                          <p dir="auto">{t.offer.body.replace("{n}", String(offerPerDay))}</p>
                        </div>
                        <Button variant="primary" size="sm" onClick={() => setSigninOpen(true)}>{t.offer.button}</Button>
                      </div>
                    )}
                    {/* The last request failed (no connection, a limit…): one click sends it again. */}
                    {index === items.length - 1 && !running && lastRequest && (
                      <div className={s.answerActions}>
                        <Button variant="secondary" size="sm" icon="repeat" onClick={() => startRun(lastRequest, undefined, true)}>{t.work.tryAgain}</Button>
                      </div>
                    )}
                  </div>
                );
            }
          })}
        </div>

        <div className={s.footer}>
          {proposal && !(panel.open && panel.mode === "docked" && tab === "project") && <Button variant="secondary" icon="file" onClick={() => setReviewOpen(true)}>
            {toolsText.pending.replace("{count}", String(proposal.files.length))}
          </Button>}
          {quote && <div className={s.quotedDraft}>
            <div><strong>{toolsText.quoteLabel}</strong><p dir="auto">{quote}</p></div>
            <IconButton icon="close" size="sm" label={toolsText.removeQuote} onClick={() => setQuote(null)} />
          </div>}
          {workMode && !running && (page || hasVariants) && <div>
            <Button variant="ghost" size="sm" onClick={() => {
              if (hasVariants) setVariantsOpen(true);
              else { setDraft((text) => text.startsWith(variantRequest(language)) ? text : variantRequest(language) + text); setFocusRequest((value) => value + 1); }
            }}>{hasVariants ? (language === "ar" ? "قارن التصميمين" : "Compare designs") : (language === "ar" ? "جرّب تصميمين" : "Try two designs")}</Button>
          </div>}
          {status && (
            <div className={s.status} role="status">
              {/* The task's first run: a plain "setting up" line instead of the live status. */}
              <StatusIcon status={quietStatus ? "working" : isWebSearch(status.phase, status.text) ? "searching" : status.phase} label={quietStatus ? t.work.startingUp : status.text} size={20} />
              <span dir="auto">{quietStatus ? t.work.startingUp : status.text}</span>
            </div>
          )}
          {items.filter((item): item is Extract<Item, { kind: "permission" }> => item.kind === "permission" && item.answer === undefined).map((item) => {
            const ev = item.event;
            return <PermissionPrompt key={item.id} level={approvalTone(ev)} levelLabel={t.work.levels[ev.level]} title={ev.title}
              description={ev.description} details={ev.details} detailsLabels={{ show: t.work.showCommand, hide: t.work.hideCommand }}
              icon={ev.details ? "terminal" : undefined}
              actions={<>
                <Button variant="primary" onClick={() => answer(item, true)}>{ev.allowLabel}</Button>
                {ev.tool && bridge.agent && <Button variant="secondary" onClick={() => answer(item, true, true)}>{t.work.allowForTask}</Button>}
                <Button variant="ghost" onClick={() => answer(item, false)}>{ev.denyLabel}</Button>
              </>} />;
          })}
          {modelLabel && <div><Button variant="ghost" size="sm" onClick={onOpenModel}>{language === "ar" ? "النموذج" : "Model"} · <bdi>{modelLabel}</bdi></Button></div>}
          {running && (
            <div className={s.progressRow}>
              <div className={s.progress} role="progressbar" aria-label={progressLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fraction === null ? undefined : Math.round(fraction * 100)}>
                <div className={s.progressTrack}>
                  <div className={fraction === null ? s.progressMoving : s.progressFill} style={fraction === null ? undefined : { width: `${Math.max(4, fraction * 100)}%` }} />
                </div>
                <span className={s.progressLabel} dir="auto">{progressLabel}</span>
              </div>
              <Button variant="secondary" size="sm" icon="close" onClick={() => runRef.current?.stop()}>{t.work.stop}</Button>
            </div>
          )}
          <RequestMode language={language} scope={scope} onChange={setScope} folder={projectFolder}
            onFolder={projectFolder && bridge.tasks ? () => { void bridge.tasks?.openFolder({ taskId }); } : undefined}
            folderLabel={context.openFolder} />
          {workMode && !draft.trim() && <SmartActions t={t} language={language} files={files.files} onPick={(text) => { setDraft(text); setFocusRequest((x) => x + 1); }} />}
          {workMode && pointed && (
            <div className={s.queued}>
              <span className={s.pointChip}>
                <Icon name="search" size={14} />
                <span dir="auto">{t.work.pointingAt} {pointLabel}</span>
                <IconButton icon="close" size="sm" label={t.work.removeQueued} onClick={() => setPointed(null)} />
              </span>
            </div>
          )}
          {queue.length > 0 && (
            <div className={s.queued}>
              {queue.map((q, i) => (
                <span key={`${i}-${q.text}`} className={s.queuedChip}>
                  <span dir="auto">{t.work.queued}: {q.text}</span>
                  <IconButton icon="close" size="sm" label={`${t.work.removeQueued}: ${q.text}`} onClick={() => setQueue((list) => list.filter((_, j) => j !== i))} />
                </span>
              ))}
            </div>
          )}
          <Composer
            disabled={!!proposal || reviewOpen || (running && (!!quote || (workMode && (!!files.files.length || !!pointed))))}
            onContextMenu={workMode && files.available && !running ? (event) => openMenu(event, t.work.followUpPlaceholder, [
              { label: t.attach, icon: "paperclip", onSelect: files.choose },
            ]) : undefined}
            onAttachmentContextMenu={(event, attachment) => openMenu(event, t.attachedFiles, [
              { label: t.removeAttachment, icon: "close", onSelect: () => files.remove(attachment.id) },
            ])}
            value={draft}
            onValueChange={setDraft}
            focusRequest={focusRequest}
            placeholder={running ? t.work.queuePlaceholder : t.work.followUpPlaceholder}
            inputLabel={t.work.followUpPlaceholder}
            sendLabel={t.send}
            attachLabel={t.attach}
            onSubmit={(text) => {
              if (running) { setQueue((q) => [...q, { text, scope }]); return; }
              startRun(text, workMode ? files.files : undefined, false, workMode && pointed ? { label: pointLabel, context: pointContext } : undefined, undefined, quote ?? undefined);
              if (workMode) { files.clear(); setPointed(null); }
              setQuote(null);
            }}
            onAttach={workMode && files.available && !running ? files.choose : undefined}
            onDropFiles={workMode && files.available && !running ? files.drop : undefined}
            onPasteImages={workMode && files.available && !running ? files.paste : undefined}
            extra={workMode && <CheckToggle t={t} on={check} onChange={setCheck} disabled={running || (reviewMode && !files.files.length)} />}
            options={bridge.agent && <>
              {workMode && <ReviewToggle language={language} on={reviewMode} onChange={setReviewMode} withFiles={!!files.files.length} disabled={running || !!proposal} />}
              {workMode && <Button variant="ghost" size="sm" icon="file" onClick={() => void openBrief()}>{brief.enabled ? toolsText.briefIncluded : toolsText.brief}</Button>}
              <Button variant="ghost" size="sm" icon="sidebarRight" onClick={() => { setTab("outline"); panel.onOpen(); }}>{toolsText.outline}</Button>
            </>}
            attachments={workMode ? files.chips : []}
            onRemoveAttachment={files.remove}
            removeLabel={t.removeAttachment}
          />
        </div>
      </section>

      {panel.open && panel.mode === "docked" && (
        <Splitter label={t.layout.resize} width={chatWidth} onChange={setChatWidth} containerRef={workRef} min={340} minAfter={320} initial={480} />
      )}
      {panel.open && panel.mode === "overlay" && <div className={s.scrim} onClick={panel.onClose} />}
      {panel.open && <aside className={[s.panel, panel.mode === "overlay" ? s.panelOver : ""].filter(Boolean).join(" ")}
        onContextMenu={(event) => openMenu(event, t.work.panelTabs, [
          { label: desk.scratch, icon: "pencil", onSelect: () => setTab("scratch") },
          { label: desk.fileTrail, icon: "file", onSelect: () => setTab("trail") },
          { label: t.layout.hidePanel, icon: "sidebarRight", onSelect: panel.onClose },
        ])}>
        <div className={s.panelHead}>
          <Segmented
            ariaLabel={t.work.panelTabs}
            value={tab}
            onChange={setTab}
            options={[
              { value: "project", label: context.project },
              // No page to preview: no Preview tab, rather than an empty panel.
              ...(page && bridge.tasks ? [{ value: "preview" as const, label: t.work.tabPreview }] : []),
              { value: "files", label: language === "ar" ? "النتائج" : "Deliverables" },
              { value: "rewind", label: t.work.tabRewind },
              ...(tab === "outline" ? [{ value: "outline" as const, label: toolsText.outline }] : []),
              ...(tab === "scratch" ? [{ value: "scratch" as const, label: desk.scratch }] : []),
              ...(tab === "trail" ? [{ value: "trail" as const, label: desk.fileTrail }] : []),
            ]}
          />
          <IconButton icon="close" size="sm" label={t.layout.hidePanel} className={s.panelClose} onClick={panel.onClose} />
        </div>
        <div key={tab} className={`${s.panelBody} ${s.tabBody}`}>
          {tab === "project" ? (
            <section className={s.projectOverview}>
              <div className={s.projectFolder}>
                <strong>{context.folder}</strong>
                <FolderSummary language={language} folder={projectFolder}
                  onClick={projectFolder && bridge.tasks ? () => { void bridge.tasks?.openFolder({ taskId }); } : undefined} label={context.openFolder} />
              </div>
              {questionInPanel && showQuestion(question)}
              {proposal && <Button variant="primary" size="sm" icon="file" onClick={() => setReviewOpen(true)}>{context.ready}</Button>}
              {fileCount > 0
                ? <Button variant="secondary" size="sm" iconEnd="arrowRight" onClick={() => setTab("files")}>{context.deliverables}</Button>
                : !questionInPanel && !proposal && <p>{running ? context.projectIntro : context.noFiles}</p>}
            </section>
          ) : tab === "scratch" ? (
            <Scratchpad taskId={taskId} language={language} onDraft={(note) => {
              setDraft((draft) => draft ? `${draft}\n\n${note}` : note);
              if (panel.mode === "overlay") panel.onClose();
              setFocusRequest((n) => n + 1);
            }} />
          ) : tab === "trail" ? (
            <FileTrail entries={trail} language={language} onOpen={(path) => {
              setFileToOpen((prev) => ({ path, n: (prev?.n ?? 0) + 1 }));
              setTab("files");
            }} />
          ) : tab === "outline" ? (
            <ChatOutline turns={items.filter((item): item is Extract<Item, { kind: "user" }> => item.kind === "user")}
              active={outlineActive} language={language} onJump={(id) => {
                const turn = document.getElementById(`turn-${id}`);
                if (!turn) return;
                setOutlineActive(id);
                if (panel.mode === "overlay") panel.onClose();
                turn.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
                turn.focus({ preventScroll: true });
              }} />
          ) : tab === "files" && bridge.tasks ? (
            <FilesPanel t={t} language={language} taskId={taskId} version={pageVersion} onNotice={setNotice} openRequest={fileToOpen} onPreview={(file) => {
              setPreferredPage(file);
              setPage(file);
              setTab("preview");
              setComparing(false);
            }} />
          ) : tab === "preview" || tab === "files" ? (
            page && bridge.tasks ? (
              <div className={s.preview} onContextMenu={(event) => openMenu(event, t.work.tabPreview, [
                { label: t.work.openInBrowser, icon: "browser", onSelect: () => bridge.tasks?.openPreview({ taskId, page }) },
                { label: t.context.reloadPreview, icon: "repeat", onSelect: () => setPageVersion((n) => n + 1) },
                ...(!comparing ? [{ label: picking ? t.work.pointCancel : t.work.point, icon: "search" as const, onSelect: () => setPicking((p) => !p) }] : []),
                ...(checkpoints.length ? [{ label: t.work.compare, icon: "rewind" as const, onSelect: () => setComparing((c) => !c) }] : []),
              ])}>
                <div className={s.previewBar}>
                  <span className={s.previewPage} dir="ltr">{page}</span>
                  <span className={s.previewActions}>
                    {!comparing && (
                      <Button variant={picking ? "secondary" : "ghost"} size="sm" icon="search" aria-pressed={picking} onClick={() => setPicking((p) => !p)} title={t.work.pointHint}>
                        <span className={s.btnLabel}>{picking ? t.work.pointCancel : t.work.point}</span>
                      </Button>
                    )}
                    {/* Before / after: compares with the newest Rewind point (just before the last change). */}
                    {checkpoints.length > 0 && (
                      <Button variant={comparing ? "secondary" : "ghost"} size="sm" icon="rewind" aria-pressed={comparing} onClick={() => setComparing((c) => !c)} title={t.work.compare}>
                        <span className={s.btnLabel}>{t.work.compare}</span>
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" iconEnd="arrowRight" onClick={() => bridge.tasks?.openPreview({ taskId, page })} title={t.work.openInBrowser}><span className={s.btnLabel}>{t.work.openInBrowser}</span></Button>
                  </span>
                </div>
                {comparing && checkpoints.length > 0 ? (
                  <Compare
                    taskId={taskId}
                    page={page}
                    pointId={checkpoints[checkpoints.length - 1]!.id}
                    version={pageVersion}
                    labels={{ before: t.work.before, after: t.work.after, handle: t.work.compareHandle }}
                  />
                ) : (
                /* Sandboxed: the page can run its own scripts but can't reach the app. */
                <iframe
                  ref={frameRef}
                  key={`${pageVersion}-${picking}`}
                  className={[s.frame, picking ? s.framePicking : ""].filter(Boolean).join(" ")}
                  title={t.work.previewTitle}
                  src={previewUrl(taskId, page) + (picking ? "?encelium-pick=1" : "")}
                  sandbox="allow-scripts allow-forms allow-modals"
                />
                )}
              </div>
            ) : (
              <div className={s.empty}>
                <span className={s.emptyIcon}><Icon name="browser" size={24} /></span>
                <p>{t.work.previewEmpty}</p>
              </div>
            )
          ) : rewindItems.length === 0 ? (
            <div className={s.empty}>
              <span className={s.emptyIcon}><Icon name="rewind" size={24} /></span>
              <p>{t.work.rewindEmpty}</p>
            </div>
          ) : (
            <>
              <RewindFilmstrip items={rewindItems} selected={inspection?.id} running={running} restoreLabel={t.work.restoreHere}
                onSelect={(item) => { if (item.current) setInspection(null); else void inspectVersion(item.id); }}
                onRestore={restoreTo} onContextMenu={(event, item) => openMenu(event, t.work.tabRewind, [
                ...(!item.current && bridge.tasks?.inspectRewind && checkpoints.some((point) => point.id === item.id) ? [
                  { label: t.context.inspectPoint, icon: "search" as const, onSelect: () => void inspectVersion(item.id) },
                ] : []),
                ...(!item.current && !running ? [{ label: t.work.restoreHere, icon: "rewind" as const, onSelect: () => restoreTo(item.id) }] : []),
              ])} />
              {bridge.tasks?.inspectRewind && (
                <div className={s.rewindInspection}>
                  {inspection && (inspection.files.length ? (
                    <>
                      <label>{language === "ar" ? "ملف" : "File"}
                        <select value={inspection.file ?? ""} onChange={(event) => void inspectVersion(inspection.id, event.target.value || undefined)}>
                          <option value="">—</option>
                          {inspection.files.map((file) => <option key={file}>{file}</option>)}
                        </select>
                      </label>
                      {inspection.file && [inspection.before, inspection.current].map((value, index) => (
                        <section key={index}>
                          <strong>{language === "ar" ? (index ? "الآن" : "قبل") : (index ? "Current" : "Before")}</strong>
                          <pre dir="auto">{value ?? (language === "ar" ? "لا توجد معاينة نصية" : "No text preview")}</pre>
                        </section>
                      ))}
                    </>
                  ) : <p>{language === "ar" ? "لا توجد ملفات مسجّلة" : "No recorded files at this point."}</p>)}
                </div>
              )}
            </>
          )}
        </div>
      </aside>}

      {notice && (
        <div className="app-toast">
          <Toast tone="neutral" message={notice} onDismiss={() => setNotice(null)} dismissLabel={t.dismiss} />
        </div>
      )}

      <VariantsDialog taskId={taskId} language={language} version={pageVersion} open={variantsOpen && hasVariants}
        onClose={() => setVariantsOpen(false)} onChoose={(file) => {
          setPreferredPage(file);
          try { localStorage.setItem(`encelium-preferred-design:${taskId}`, file); } catch { /* keep it for this session */ }
          setTab("preview");
          setComparing(false);
          panel.onOpen();
        }} />
      <SignInDialog
        t={t}
        open={signinOpen}
        onClose={() => setSigninOpen(false)}
        onDone={(message) => { setNotice(message); setOfferPerDay(null); void checkOffer(); }}
      />
      {reviewOpen && proposal && <ReviewDialog key={proposal.files.map((file) => file.path).join("\0")}
        taskId={taskId} proposal={proposal} language={language} onClose={() => setReviewOpen(false)} onFinished={(result) => {
          if (result.checkpoint) setCheckpoints((prev) => [...prev, result.checkpoint!]);
          if (result.changes.length) setTrail((prev) => [...prev, ...result.changes.map((file) => ({ ...file, turn: counter.current }))]);
          if (result.applied) setPageVersion((n) => n + 1);
          if (!result.remaining) { setProposal(null); setReviewOpen(false); }
          else void refreshReview();
          const notices = [result.applied ? toolsText.applied.replace("{count}", String(result.applied)) : "",
            result.skipped.length ? toolsText.skipped.replace("{count}", String(result.skipped.length)) : ""].filter(Boolean);
          if (notices.length) setNotice(notices.join(" "));
        }} />}
      {briefOpen && <BriefDialog taskId={taskId} initial={brief} language={language} onClose={() => setBriefOpen(false)}
        onSaved={(value) => { setBrief(value); setBriefOpen(false); setNotice(toolsText.briefSaved); }} />}
    </main>
  );
}
