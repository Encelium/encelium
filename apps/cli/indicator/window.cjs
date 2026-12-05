const { app, BrowserWindow, screen } = require("electron");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const profile = mkdtempSync(path.join(tmpdir(), "encelium-indicator-"));
app.setName("Encelium CLI");
app.setPath("userData", profile);
app.on("quit", () => {
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chromium can briefly retain its cache on Windows. */ }
});

let window;
let ready = false;
let working = false;
let searching = false;
let ending = false;
function position() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  window.setBounds({ x: area.x + area.width - 84, y: area.y + area.height - 84, width: 68, height: 68 });
}
function update() {
  if (!ready || ending) return;
  window.webContents.send("indicator:searching", searching);
  if (working && !window.isVisible()) {
    position();
    window.showInactive();
  } else if (!working && window.isVisible()) window.hide();
}

process.on("message", state => {
  searching = state === "searching";
  working = searching || state === "working";
  update();
});
process.once("disconnect", () => { ending = true; app.quit(); });
app.whenReady().then(async () => {
  if (ending) { app.quit(); return; }
  if (process.platform === "darwin") app.setActivationPolicy("accessory");
  window = new BrowserWindow({
    width: 68, height: 68, title: "Encelium CLI activity", show: false, frame: false,
    backgroundColor: "#00000000", transparent: true, hasShadow: false, resizable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.setIgnoreMouseEvents(true);
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.once("ready-to-show", () => { ready = true; update(); });
  screen.on("display-metrics-changed", () => { if (window.isVisible()) position(); });
  await window.loadFile(path.join(__dirname, "index.html"));
}).catch(() => app.quit());
