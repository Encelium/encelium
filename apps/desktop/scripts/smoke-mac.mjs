import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const profile = await mkdtemp(path.join(os.tmpdir(), "encelium-mac-smoke-"));
const binary = path.join(process.argv[2], "Contents/MacOS/Encelium");
const child = spawn(binary, ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1", "--lang=en-US"], {
  stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, ENCELIUM_PROFILE_DIR: profile, ENCELIUM_DEV_URL: "" },
});
let announcedPort = 0;
child.stderr.setEncoding("utf8").on("data", text => {
  process.stderr.write(text);
  const endpoint = text.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
  if (endpoint) announcedPort = Number(endpoint[1]);
});
const exited = once(child, "exit");
let socket;
try {
  let ready = false;
  for (let attempt = 0; attempt < 80 && !ready; attempt++) {
    await delay(400);
    assert.equal(child.exitCode, null, "The packaged app quit before showing its window");
    const address = await readFile(path.join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
    const port = announcedPort || Number(address.split("\n")[0]);
    if (!port) continue;
    const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
    const page = pages.find(p => p.type === "page" && p.url.startsWith("file:") && p.url.endsWith("/dist/index.html"));
    if (!page) continue;
    if (!socket) {
      socket = new WebSocket(page.webSocketDebuggerUrl);
      await once(socket, "open", { signal: AbortSignal.timeout(5000) });
    }
    const reply = once(socket, "message", { signal: AbortSignal.timeout(5000) });
    socket.send(JSON.stringify({ id: attempt + 1, method: "Runtime.evaluate", params: {
      expression: `(async () => !!(document.querySelector("#root button") &&
        window.encelium?.platform === "darwin" && (await window.encelium.getSettings()).theme === "light"))()`,
      awaitPromise: true, returnByValue: true,
    } }));
    const [message] = await reply;
    ready = JSON.parse(message.data).result?.result?.value === true;
  }
  assert.ok(ready, "The installed renderer, preload and settings IPC did not become ready");
  console.log("Verified the packaged macOS window and settings IPC.");
} finally {
  socket?.close();
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await exited;
  await rm(profile, { recursive: true, force: true });
}
