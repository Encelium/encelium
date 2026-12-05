import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// The helper receives activity transitions only. Closing the pipe also dismisses
// the window if the terminal is closed in the middle of a request.
export class DesktopIndicator {
  private helper?: ChildProcess;
  private idleTimeout?: ReturnType<typeof setTimeout>;
  private state: "idle" | "working" | "searching" = "idle";
  private unavailable = false;

  setWorking = (busy: boolean, searching = false) => {
    const state = busy ? (searching ? "searching" : "working") : "idle";
    if (this.state === state || this.unavailable) return;
    this.state = state;
    clearTimeout(this.idleTimeout);
    if (busy && !this.helper) {
      try {
        const electron: string = createRequire(import.meta.url)("electron");
        const entry = fileURLToPath(new URL("./indicator/window.cjs", import.meta.url));
        const env = { ...process.env };
        delete env.ELECTRON_RUN_AS_NODE;
        delete env.ENCELIUM_API_KEY;
        delete env.ENCELIUM_INVITE_CODE;
        const child = spawn(electron, [entry], { env, windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"] });
        this.helper = child;
        const ended = () => {
          if (this.helper !== child) return;
          this.helper = undefined;
          this.state = "idle";
        };
        child.once("error", ended);
        child.once("exit", ended);
      } catch {
        // Headless installations can omit the optional Electron runtime.
        this.unavailable = true;
        return;
      }
    }
    if (this.helper?.connected) this.helper.send(state, () => {});
    if (!busy && this.helper) this.idleTimeout = setTimeout(() => this.close(), 10_000).unref();
  };

  close() {
    clearTimeout(this.idleTimeout);
    this.state = "idle";
    if (this.helper?.connected) this.helper.disconnect();
    this.helper = undefined;
  }
}
