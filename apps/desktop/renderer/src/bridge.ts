export type ThemeSetting = "light" | "dark" | "system";
export type Language = "en" | "ar";
export type EffectiveTheme = "light" | "dark";

export interface Settings {
  theme: ThemeSetting;
  language: Language;
  effectiveTheme: EffectiveTheme;
  /** The first-run welcome has been seen. */
  welcomed: boolean;
  /** How the agent explains: "full" (good for beginners) or "short". */
  detail: "full" | "short";
}

export interface ProviderOption { id: string; name: string; needsKey: boolean; keyUrl: string | null; local: boolean }
export type ModelState = { mode: "encelium" } | { mode: "own"; presetId: string; baseUrl: string | null; model: string; hasKey: boolean };
export interface ModelInput { presetId: string; baseUrl?: string; apiKey?: string; model?: string }
export interface ProjectBrief { text: string; enabled: boolean }
export interface ReviewProposal { id: string; files: { path: string; before: string | null; after: string | null }[] }
export interface ReviewResult {
  applied: number; changes: import("./agent/types").FileChange[]; skipped: string[]; remaining: number;
  checkpoint: { id: string; label: string; at: number } | null;
}
type ArchiveResult = { ok: true; path: string; count: number } | { ok: false; reason: "canceled" | "empty" | "too-big" | "too-many" | "missing" | "failed" };
export type ModelFailure = "no-network" | "bad-key" | "not-found" | "rate-limited" | "server" | "bad-response" | "bad-address" | "no-key" | "no-model" | "no-encryption" | "not-saved" | "model-unavailable" | "no-tools" | "too-long" | "unknown-provider";
export type TestResult = { ok: true; models: string[] } | { ok: false; reason: ModelFailure };

export interface AgentBridge {
  start(input: { taskId: string; prompt: string; language: Language; folder?: string; attachments?: Attachment[]; check?: boolean; scope?: import("./agent/types").RequestScope; retry?: boolean; editLast?: string; review?: boolean; quote?: string; pointed?: { label: string; context: string }; detail?: "full" | "short"; folderName?: string }): Promise<{ runId: string; folder?: string }>;
  respond(input: { runId: string; requestId: string; allowed: boolean; remember?: boolean }): Promise<void>;
  answer(input: { runId: string; requestId: string; text: string }): Promise<void>;
  stop(input: { runId: string }): Promise<void>;
  restore(input: { taskId: string; checkpointId: string; language: Language }): Promise<{ ok: true; checkpoint?: { id: string; label: string; at: number } | null } | { ok: false; message: string }>;
  onEvent(callback: (runId: string, event: import("./agent/types").AgentEvent) => void): () => void;
  review(input: { taskId: string }): Promise<ReviewProposal | null>;
  finishReview(input: { taskId: string; id: string; selected: string[]; discard?: boolean; language: Language }): Promise<ReviewResult>;
}

export interface Attachment { path: string; name: string; size: number; kind: "image" | "file" }
export interface AttachmentsBridge {
  choose(): Promise<Attachment[]>;
  describeDropped(files: FileList | File[]): Promise<Attachment[]>;
  savePasted(input: { data: string; type: string }): Promise<Attachment | null>;
  /** A small data: URL preview of a picture, or null. */
  thumbnail(input: { path: string }): Promise<string | null>;
}

export interface StatusInfo {
  model: string;
  git: { installed: boolean; branch: string | null; changes: number } | null;
  stats: { tokensIn: number; tokensOut: number; estimated: boolean; apiMs: number; workMs: number } | null;
  running: boolean;
  ramMB: number;
}

export interface MyRecipe { id: string; title: string; prompt: string; createdAt: number }

export interface TaskSummary { id: string; title: string; folder: string; updatedAt: number }
/** What was shown on screen, saved per task: agent events plus a few bookkeeping entries. */
export type StoredEvent =
  | import("./agent/types").AgentEvent
  | { type: "user"; text: string; attachments?: string[]; pointed?: string; quote?: string; scope?: import("./agent/types").RequestScope }
  | { type: "message"; text: string }
  | { type: "permission-answer"; requestId: string; allowed: boolean; remember?: boolean }
  | { type: "restored"; checkpointId: string }
  | { type: "retried" }
  | { type: "answer"; requestId: string; text: string };

export interface TaskFile { path: string; size: number }
export type FileView =
  | { kind: "text"; size: number; text: string }
  | { kind: "image" | "large" | "binary"; size: number }
  | { kind: "missing" };

export interface TasksBridge {
  list(): Promise<TaskSummary[]>;
  events(input: { taskId: string }): Promise<StoredEvent[]>;
  delete(input: { taskId: string }): Promise<void>;
  today(): Promise<{ id: string; title: string; requests: number; files: number; workMs: number }[]>;
  rename(input: { taskId: string; title: string }): Promise<boolean>;
  onOpenRequest(callback: (taskId: string) => void): () => void;
  openFolder(input: { taskId: string }): Promise<void>;
  chooseFolder(): Promise<{ ok: true; path: string; name: string } | { ok: false; reason: "canceled" | "too-broad" }>;
  findPreview(input: { taskId: string }): Promise<string | null>;
  openPreview(input: { taskId: string; page: string }): Promise<void>;
  listFiles(input: { taskId: string }): Promise<TaskFile[]>;
  inspectRewind(input: { taskId: string; checkpointId: string; file?: string }): Promise<{ files: string[]; before?: string | null; current?: string | null }>;
  previewBulk(input: { folder: string; recipe: string; label?: string }): Promise<{ token: string; rows: { from: string; to: string; conflict: boolean }[] }>;
  applyBulk(input: { token: string; selected: string[] }): Promise<{ moved: number; skipped: string[] }>;
  readFile(input: { taskId: string; path: string }): Promise<FileView>;
  showFile(input: { taskId: string; path: string }): Promise<void>;
  exportFile(input: { taskId: string; path: string }): Promise<"saved" | "failed" | "canceled">;
  saveZip(input: { taskId: string }): Promise<ArchiveResult>;
  saveHandoff(input: { taskId: string; selected: string[]; guide: boolean; notes: string; language: Language }): Promise<ArchiveResult>;
  getBrief(input: { taskId: string }): Promise<ProjectBrief>;
  saveBrief(input: { taskId: string } & ProjectBrief): Promise<ProjectBrief>;
  onFilesChanged(callback: (taskId: string) => void): () => void;
}

export type UsageInfo = { requestsToday: number; requestLimit: number; tokensToday?: number; resetsAt: string; tier?: "anonymous" | "signedIn"; offer?: { signIn: true; perDay: number; via: string[] } | null };
export type SigninInput = { method: "google" } | { method: "email-start"; email: string } | { method: "email-verify"; email: string; code: string };
export type SigninResult = { ok: true; devCode?: string } | { ok: false; reason: string; detail?: string };

export interface Bridge {
  platform?: string;
  /** Only inside the desktop app; in a plain browser the demo agent is used instead. */
  agent?: AgentBridge;
  tasks?: TasksBridge;
  attachments?: AttachmentsBridge;
  /** Desktop app only. */
  window?: { setCompact(on: boolean): Promise<void>; setOnTop(on: boolean): Promise<void>; setProgress(state: { value?: number; label: string } | null): Promise<void> };
  copyText?(text: string): Promise<void>;
  /** Facts for the status bar (desktop app only). */
  status?(input: { taskId?: string }): Promise<StatusInfo>;
  git?: {
    start(input: { taskId: string; message: string }): Promise<{ ok: true } | { ok: false; reason: "not-installed" | "failed"; detail?: string }>;
    save(input: { taskId: string; message: string }): Promise<{ ok: true } | { ok: false; reason: "not-installed" | "failed"; detail?: string }>;
  };
  /** Access to the Encelium model through the gateway (desktop app only). */
  access?: {
    get(): Promise<{ connected: boolean; gatewayUrl: string; builtInAddress: boolean }>;
    connect(input: { gatewayUrl: string; code: string }): Promise<{ ok: true } | { ok: false; reason: ModelFailure }>;
    disconnect(): Promise<{ ok: boolean }>;
    usage(): Promise<UsageInfo | null>;
    signin(input: SigninInput): Promise<SigninResult>;
  };
  /** The person's own recipes (desktop app only). */
  recipes?: {
    list(): Promise<MyRecipe[]>;
    save(input: { title: string; prompt: string }): Promise<MyRecipe | null>;
    delete(input: { id: string }): Promise<void>;
  };
  getSettings(): Promise<Settings>;
  setSettings(patch: Partial<Pick<Settings, "theme" | "language" | "welcomed" | "detail">>): Promise<Settings>;
  onEffectiveTheme(callback: (theme: EffectiveTheme) => void): () => void;
  models: {
    presets(): Promise<ProviderOption[]>;
    get(): Promise<ModelState>;
    test(input: ModelInput): Promise<TestResult>;
    save(input: ModelInput): Promise<{ ok: true } | { ok: false; reason: ModelFailure }>;
    reset(): Promise<{ ok: true } | { ok: false; reason: ModelFailure }>;
  };
}

declare global {
  interface Window { encelium?: Bridge }
}

// Outside Electron (e.g. opening the renderer in a normal browser while designing),
// fall back to a stand-in that keeps settings in localStorage.
function browserFallback(): Bridge {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const effective = (t: ThemeSetting): EffectiveTheme => (t === "system" ? (media.matches ? "dark" : "light") : t);
  const read = (): Omit<Settings, "effectiveTheme"> => {
    try {
      const s = JSON.parse(localStorage.getItem("encelium.settings") ?? "{}");
      return { theme: s.theme ?? "light", language: s.language ?? (navigator.language.startsWith("ar") ? "ar" : "en"), welcomed: !!s.welcomed, detail: s.detail === "short" ? "short" : "full" };
    } catch {
      return { theme: "light", language: "en", welcomed: false, detail: "full" };
    }
  };
  return {
    async getSettings() { const s = read(); return { ...s, effectiveTheme: effective(s.theme) }; },
    async setSettings(patch) {
      const s = { ...read(), ...patch };
      try { localStorage.setItem("encelium.settings", JSON.stringify(s)); } catch { /* storage blocked: keep in memory only */ }
      return { ...s, effectiveTheme: effective(s.theme) };
    },
    onEffectiveTheme(callback) {
      const handler = () => callback(effective(read().theme));
      media.addEventListener("change", handler);
      return () => media.removeEventListener("change", handler);
    },
    // Design-time stand-in only: no network, keys are never stored. "bad" as a key simulates a wrong key.
    models: (() => {
      let state: ModelState = { mode: "encelium" };
      const wait = () => new Promise((r) => setTimeout(r, 600));
      return {
        async presets() {
          return [
            { id: "openai", name: "OpenAI", needsKey: true, keyUrl: "https://platform.openai.com/api-keys", local: false },
            { id: "anthropic", name: "Anthropic (Claude)", needsKey: true, keyUrl: "https://console.anthropic.com/settings/keys", local: false },
            { id: "gemini", name: "Google Gemini", needsKey: true, keyUrl: "https://aistudio.google.com/apikey", local: false },
            { id: "openrouter", name: "OpenRouter", needsKey: true, keyUrl: "https://openrouter.ai/keys", local: false },
            { id: "ollama", name: "Ollama", needsKey: false, keyUrl: null, local: true },
          ];
        },
        async get() { return state; },
        async test(input) { await wait(); return input.apiKey === "bad" ? { ok: false, reason: "bad-key" } : { ok: true, models: ["model-large", "model-small"] }; },
        async save(input) { await wait(); state = { mode: "own", presetId: input.presetId, baseUrl: input.baseUrl ?? null, model: input.model ?? "", hasKey: !!input.apiKey }; return { ok: true }; },
        async reset() { state = { mode: "encelium" }; return { ok: true }; },
      };
    })(),
  };
}

export const bridge: Bridge = window.encelium ?? browserFallback();
