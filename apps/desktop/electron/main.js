// Encelium — Electron main process.
// Owns the window, the native title bar buttons, and the user's settings file.
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeTheme, screen, shell, Tray } from "electron";
import { spawn, spawnSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initModels } from "./models.js";
import { initAgent } from "./agent.js";
import { initTasks } from "./tasks.js";
import { initAttachments } from "./attachments.js";
import { initRecipes } from "./recipes.js";
import { initAccess } from "./access.js";

const here = path.dirname(fileURLToPath(import.meta.url));
app.setName("Encelium"); // user data lives in %APPDATA%\Encelium, not under the package name
// The app was renamed from Enceladus: on the first run under the new name, move the old
// data folder over so the person's chats, settings and invite code survive the rename.
if (!process.env.ENCELIUM_PROFILE_DIR) {
  const newData = app.getPath("userData");
  const oldData = path.join(app.getPath("appData"), "Enceladus");
  if (!existsSync(newData) && existsSync(oldData)) {
    try { renameSync(oldData, newData); } catch { /* start clean rather than fail */ }
  }
}
// Automated tests run in their own profile, so they never touch the person's chats or settings
// (and can run while the person's copy is open: the single-instance lock is per profile).
if (process.env.ENCELIUM_PROFILE_DIR) app.setPath("userData", process.env.ENCELIUM_PROFILE_DIR);
const devUrl = process.env.ENCELIUM_DEV_URL;

// Title bar colors must match --color-bg-sunken / --color-text-muted in tokens.css.
const chrome = {
  light: { bg: "#F4F7FA", bar: "#EBF0F4", symbol: "#4A5866" },
  dark: { bg: "#0F1317", bar: "#12171C", symbol: "#A1ABB5" },
};
const TITLE_BAR_HEIGHT = 40;

// ── Settings ────────────────────────────────────────────────────────
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
const defaults = () => ({
  theme: "light", // light is the default; "dark" and "system" are options
  language: app.getLocale().toLowerCase().startsWith("ar") ? "ar" : "en",
  welcomed: false, // the first-run welcome has been seen
  detail: "full", // how the agent explains: "full" (beginners) or "short"
});
let settings;

async function loadSettings() {
  try {
    const saved = JSON.parse(await readFile(settingsFile(), "utf8"));
    settings = { ...defaults(), ...pick(saved) };
  } catch {
    settings = defaults(); // first run, or an unreadable file: start clean
  }
}

async function saveSettings() {
  await mkdir(path.dirname(settingsFile()), { recursive: true });
  await writeFile(settingsFile(), JSON.stringify(settings, null, 2));
}

// Only accept known keys and values from the renderer.
function pick(patch) {
  const out = {};
  if (["light", "dark", "system"].includes(patch?.theme)) out.theme = patch.theme;
  if (["en", "ar"].includes(patch?.language)) out.language = patch.language;
  if (typeof patch?.welcomed === "boolean") out.welcomed = patch.welcomed;
  if (["full", "short"].includes(patch?.detail)) out.detail = patch.detail;
  return out;
}

const effectiveTheme = () => (nativeTheme.shouldUseDarkColors ? "dark" : "light");

// ── Window ──────────────────────────────────────────────────────────
let win = null;
/** The Windows app identity: the installed app's (matches appId in electron-builder.yml), or a separate one in development. */
const APP_ID = app.isPackaged ? "app.encelium.desktop" : "app.encelium.desktop.dev";
// Installed: the plain copy next to app.asar (Windows can't read icons from inside the archive).
const ICON = app.isPackaged ? path.join(process.resourcesPath, "icon.ico") : path.join(here, "../build/icon.ico");
const NORMAL_MIN = { width: 720, height: 520 };
const COMPACT = { width: 460, height: 760, minWidth: 380, minHeight: 480 };
/** Where the window was before compact mode, to go back to it. */
let normalBounds = null;

function applyChrome() {
  if (!win) return;
  const c = chrome[effectiveTheme()];
  win.setBackgroundColor(c.bg);
  if (process.platform === "win32") win.setTitleBarOverlay({ color: c.bar, symbolColor: c.symbol, height: TITLE_BAR_HEIGHT });
  win.webContents.send("theme:effective", effectiveTheme());
}

function createWindow() {
  const c = chrome[effectiveTheme()];
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: NORMAL_MIN.width,
    minHeight: NORMAL_MIN.height,
    show: false,
    title: "Encelium",
    ...(process.platform === "win32" ? { icon: ICON } : {}),
    backgroundColor: c.bg,
    titleBarStyle: "hidden",
    ...(process.platform === "darwin" ? { trafficLightPosition: { x: 12, y: 13 } }
      : { titleBarOverlay: { color: c.bar, symbolColor: c.symbol, height: TITLE_BAR_HEIGHT } }),
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  // Tell the taskbar exactly which icon to use.
  if (process.platform === "win32") win.setAppDetails({ appId: APP_ID, appIconPath: ICON, appIconIndex: 0 });
  win.once("ready-to-show", () => win.show());
  // The close button hides to the tray instead of quitting (see makeTray). Exit there quits.
  win.on("close", (event) => {
    if (process.platform !== "win32" || quitting) return;
    event.preventDefault();
    win.hide();
    makeTray();
  });
  win.on("closed", () => { win = null; });

  // Never open other pages inside the app: web links go to the user's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault();
  });
  // Keep editing in Chromium so the usual undo history and composer paste events still work.
  win.webContents.on("context-menu", (_event, { isEditable, editFlags, frame }) => {
    if (!win) return;
    const ar = settings.language === "ar";
    const copy = { role: "copy", label: ar ? "نسخ" : "Copy", enabled: editFlags.canCopy };
    if (!isEditable) {
      // Preview pages are isolated frames. Only offer normal selection copy inside one.
      if (frame && frame !== win.webContents.mainFrame && editFlags.canCopy) {
        Menu.buildFromTemplate([copy]).popup({ window: win });
      }
      return;
    }
    Menu.buildFromTemplate([
      { role: "undo", label: ar ? "تراجع" : "Undo", enabled: editFlags.canUndo },
      { role: "redo", label: ar ? "إعادة" : "Redo", enabled: editFlags.canRedo },
      { type: "separator" },
      { role: "cut", label: ar ? "قص" : "Cut", enabled: editFlags.canCut },
      copy,
      { role: "paste", label: ar ? "لصق" : "Paste", enabled: editFlags.canPaste },
      { role: "selectAll", label: ar ? "تحديد الكل" : "Select all", enabled: editFlags.canSelectAll },
    ]).popup({ window: win });
  });

  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(here, "../dist/index.html"));
}

// ── Tray ─────────────────────────────────────────────────────
// Closing the window hides it to the tray; "Exit" there is the only way the app quits.
let tray = null;
let quitting = false;
const showWindow = () => {
  if (!win) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
};
function makeTray() {
  if (tray || process.platform !== "win32") return;
  const ar = settings?.language === "ar";
  tray = new Tray(ICON);
  tray.setToolTip("Encelium");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: ar ? "فتح Encelium" : "Open Encelium", click: showWindow },
    { type: "separator" },
    { label: ar ? "إنهاء Encelium" : "Exit Encelium", click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on("click", showWindow);
  tray.on("double-click", showWindow);
}

// ── IPC ─────────────────────────────────────────────────────────
ipcMain.handle("settings:get", () => ({ ...settings, effectiveTheme: effectiveTheme() }));
ipcMain.handle("settings:set", async (_event, patch) => {
  settings = { ...settings, ...pick(patch) };
  nativeTheme.themeSource = settings.theme;
  applyChrome();
  await saveSettings();
  return { ...settings, effectiveTheme: effectiveTheme() };
});

// Compact mode: a small chat-only window (the screen hides the sidebar and panel itself).
ipcMain.handle("window:compact", (_event, on) => {
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  if (on) {
    normalBounds = win.getBounds();
    const area = screen.getDisplayMatching(normalBounds).workArea;
    win.setMinimumSize(COMPACT.minWidth, COMPACT.minHeight);
    // Keep the top-right corner where it was, so the window shrinks in place.
    const x = Math.max(area.x, Math.min(normalBounds.x + normalBounds.width - COMPACT.width, area.x + area.width - COMPACT.width));
    win.setBounds({ x, y: Math.max(area.y, normalBounds.y), width: COMPACT.width, height: Math.min(COMPACT.height, area.height) }, true);
  } else {
    win.setAlwaysOnTop(false);
    win.setMinimumSize(NORMAL_MIN.width, NORMAL_MIN.height);
    if (normalBounds) win.setBounds(normalBounds, true);
    normalBounds = null;
  }
});
ipcMain.handle("window:on-top", (_event, on) => win?.setAlwaysOnTop(!!on));

// Taskbar: a progress bar under the icon while a task runs (a fraction when there's a plan,
// a moving bar when there isn't). Cleared when the task ends.
ipcMain.handle("window:progress", (_event, state) => {
  if (!win) return;
  if (!state) { win.setProgressBar(-1); return; }
  const value = typeof state.value === "number" ? Math.max(0, Math.min(1, state.value)) : null;
  win.setProgressBar(value ?? 2, { mode: value === null ? "indeterminate" : "normal" });
});
ipcMain.handle("clipboard:write", (_event, text) => clipboard.writeText(String(text ?? "")));

// ── App lifecycle ───────────────────────────────────────────────────
// The installed Windows app offers admin rights once at its own launch — one consent
// instead of UAC popups during work, and the person never has to remember to
// right-click → Run as administrator. Declined or unavailable → standard rights.
const isElevated = () => process.platform === "win32" && spawnSync("fltmc.exe", [], { windowsHide: true, stdio: "ignore" }).status === 0;
const offerAdminRelaunch = process.platform === "win32" && app.isPackaged && !process.env.ENCELIUM_PROFILE_DIR && !isElevated();
const requestElevation = () => new Promise((resolve) => {
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    `try { Start-Process -FilePath "${process.execPath}" -Verb RunAs -ErrorAction Stop } catch { exit 3 }`],
    { windowsHide: true, stdio: "ignore" });
  child.on("close", (code) => resolve(code === 0));
  child.on("error", () => resolve(false));
});

void (async () => {
  if (offerAdminRelaunch && await requestElevation()) return app.quit(); // the elevated copy is starting
  // Take over the single-instance lock. The brief retries cover the window where a just-
  // elevated copy is starting while this one is still shutting down.
  for (let attempt = 0; ; attempt++) {
    if (app.requestSingleInstanceLock()) break;
    if (attempt >= 30) return app.quit();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  if (process.platform === "win32") app.setAppUserModelId(APP_ID);
  app.whenReady().then(async () => {
    await loadSettings();
    await initModels();
    await initAccess();
    await initTasks();
    initAgent();
    initAttachments();
    initRecipes();
    nativeTheme.themeSource = settings.theme;
    nativeTheme.on("updated", applyChrome);
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
})();
