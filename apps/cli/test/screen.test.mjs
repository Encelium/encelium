import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import stringWidth from "string-width";
import { frame } from "../src/layout.ts";

test("the welcome mark keeps its two open cuts and yields space to the composer on short screens", () => {
  const view = {
    model: "encelus", provider: "gateway", project: "project", mode: "Work", session: "", credentialNeeded: false,
    tokens: 0, pending: 0, entries: [], plan: [], scroll: 0, phase: "", frame: 0, doing: false, active: false,
    queued: "", label: "Message", draft: "", caret: 0, hidden: false,
  };
  const wide = frame(view, 120, 30, false).lines.join("\n");
  assert.match(wide, /▄█████\s+│/);
  assert.match(wide, /▀█████\s+│/);
  assert.match(wide, /█████████████ +Encelium/);
  const narrow = frame(view, 39, 18, false).lines;
  assert.ok(narrow.some(line => line.includes("████████") && line.includes("Encelium")));
  assert.ok(narrow.every(line => stringWidth(line) < 39));
  assert.ok(frame(view, 39, 10, false).lines.some(line => line.includes("Write a message")));
});

test("viewport reflows wide text and keeps a multiline cursor inside resized terminals", () => {
  const draft = "draft\n".repeat(8) + "こんにちは 👩‍💻";
  const view = {
    model: "fixture", provider: "local", project: "例 · project", mode: "Work", session: "layout", credentialNeeded: false,
    tokens: 100, pending: 1, entries: [{ title: "You", rows: [{ text: "مرحبا · 你好 👩‍💻 ".repeat(40) }] }],
    plan: [], scroll: 0, phase: "", frame: 0, doing: false, active: false, queued: "", label: "Message",
    draft, caret: draft.length, hidden: false, picker: { title: "Commands", rows: [{ text: "Review" }], index: 0, hint: "Enter" },
  };
  for (const [cols, rows] of [[140, 32], [80, 24], [38, 12], [30, 9], [110, 24]]) {
    const rendered = frame(view, cols, rows, false);
    assert.equal(rendered.lines.length, rows);
    assert.ok(rendered.lines.every(line => stringWidth(line) < cols));
    assert.ok(rendered.cursor.row > 0 && rendered.cursor.row <= rows);
    assert.ok(rendered.cursor.col > 0 && rendered.cursor.col < cols);
    assert.equal(rendered.lines.some(line => line.includes("SESSION")), cols >= 100);
  }
});

test("workspace streams, queues, reviews, rewinds and restores the terminal", { timeout: 25_000 }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "encelium-tui-"));
  const folder = path.join(root, "project");
  const target = path.join(folder, "notes.txt");
  await mkdir(folder);
  await writeFile(target, "old line\n");
  await writeFile(path.join(folder, "package.json"), JSON.stringify({ scripts: { test: 'node -e "console.log(6 * 7)"' } }));
  const requests = [];
  let release;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const latest = body.messages.at(-1);
    requests.push(latest.content);
    const delta = (data, end = null) => res.write("data: " + JSON.stringify({ choices: [{ delta: data, finish_reason: end }] }) + "\n\n");
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (latest.content === "Read notes.txt") {
      delta({ content: "Reading the sample" });
      await new Promise(resolve => { release = resolve; });
      delta({ content: " is complete." }, "stop");
    } else if (latest.content === "Edit the sample") {
      delta({ tool_calls: [{ index: 0, id: "edit", type: "function", function: {
        name: "write_file", arguments: JSON.stringify({ path: "notes.txt", content: "new line\n" }),
      } }] }, "tool_calls");
    } else delta({ content: latest.role === "tool" ? "The edit is ready." : "Follow-up received." }, "stop");
    res.end("data: [DONE]\n\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const cli = fileURLToPath(new URL("../dist/encelium.mjs", import.meta.url));
  const child = spawn(process.execPath, ["--import", new URL("./tty-fixture.mjs", import.meta.url).href,
    cli, "--no-desktop-indicator", "--session", "screen-test", "--base-url", "http://127.0.0.1:" + server.address().port, "--model", "fixture"],
    { cwd: folder, env: { ...process.env, TERM: "xterm", ENCELIUM_API_KEY: "", ENCELIUM_CLI_HOME: path.join(root, "profile") } });
  const exit = once(child, "exit");
  let output = "", stdout = "", mark = 0;
  child.stderr.setEncoding("utf8").on("data", chunk => output += chunk);
  child.stdout.setEncoding("utf8").on("data", chunk => stdout += chunk);
  const send = keys => { mark = output.length; child.stdin.write(keys); };
  async function see(text) {
    for (let i = 0; i < 160; i++) {
      if (stripVTControlCharacters(output.slice(mark)).includes(text)) return;
      if (child.exitCode !== null) break;
      await delay(20);
    }
    assert.fail("Missing " + JSON.stringify(text) + " in " + stripVTControlCharacters(output.slice(mark)).slice(-1200));
  }
  try {
    await see("What are we working on?");
    send("/files\r"); await see("notes.txt");
    send("\r"); await see("old line");
    send("\x1b[B\r"); await see('"notes.txt"');
    send("\x15/provider\r"); await see("OpenAI-compatible");
    send("\x1b"); await see("Write a message");
    send("/connect\r"); await see("Input hidden");
    send("fixture-secret-only\r"); await see("Credential set");
    send("Read @not"); await see("notes.txt");
    send("\t\r"); await see("Reading the sample");
    send("Edit the sample\r"); await see("Queued");
    assert.equal(requests.length, 1);
    release();
    await see("+new line");
    assert.equal(await readFile(target, "utf8"), "old line\n");
    send("\x1b[B\r"); await see("✓ notes.txt");
    assert.equal(await readFile(target, "utf8"), "new line\n");
    send("/rewind\r"); await see("Restore this file");
    send("\x1b[B\r"); await see("✓ notes.txt");
    assert.equal(await readFile(target, "utf8"), "old line\n");
    send("/check\r"); await see("Project checks");
    send("\r"); await see("Run project script?");
    send("\x1b[B\r"); await see("Use output in next message");
    assert.ok(stripVTControlCharacters(output).includes("npm run test · Passed"));
    send("\x1b[B\r"); await see("42");
    assert.ok(!requests.some(message => String(message).includes("42")));
    send("\x15");
    send("\x0f"); await see("Resume a conversation");
    send("\x1b"); await see("Write a message");
    send("draft\x10"); await see("Commands");
    send("\x1b"); await see("draft");
    send("\x15/quit\r");
    assert.equal((await exit)[0], 0);
    assert.ok(output.includes("\x1b[?1049h") && output.includes("\x1b[?1049l"));
    assert.equal(stdout, "");
    assert.ok(!output.includes("fixture-secret-only"));
    const savedDir = path.join(root, "profile", "sessions");
    assert.deepEqual(await readdir(savedDir), ["screen-test.json"]);
    assert.ok(!(await readFile(path.join(savedDir, "screen-test.json"), "utf8")).includes("fixture-secret-only"));
  } finally {
    release?.();
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await exit; }
    server.closeAllConnections(); server.close();
    await rm(root, { recursive: true, force: true });
  }
});
