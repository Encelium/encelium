import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/encelium.mjs", import.meta.url));

function run(env, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => out += chunk);
    child.stderr.setEncoding("utf8").on("data", (chunk) => err += chunk);
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

test("CLI keeps stdout clear, resumes chats and stages project edits for review", async () => {
  const tmp = await mkdtemp(path.join(tmpdir(), "encelium-cli-test-"));
  const folder = path.join(tmp, "project");
  const home = path.join(tmp, "profile");
  await mkdir(folder);
  const target = path.join(folder, "sample.txt");
  await writeFile(target, "Original text.");
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push(body);
    const latest = body.messages.at(-1);
    let delta = { content: "Here is an answer.\nNEXT: Continue the task." };
    if (latest.role === "user" && latest.content === "Draft project change") {
      delta = { tool_calls: [{ index: 0, id: "draft", type: "function", function: {
        name: "write_file", arguments: JSON.stringify({ path: "sample.txt", content: "Revised text." }),
      } }] };
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: delta.tool_calls ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const env = { ...process.env, ENCELIUM_CLI_HOME: home, ENCELIUM_API_KEY: "temporary-test-key" };
  const model = ["--base-url", `http://127.0.0.1:${server.address().port}/v1`, "--model", "test"];
  try {
    const ask = await run(env, ["ask", "--session", "question", ...model, "Explain this"]);
    assert.deepEqual(ask, { code: 0, out: "Here is an answer.\n", err: "" });
    assert.deepEqual(requests[0].tools.map(tool => tool.function.name), ["search_web"]);
    const reply = await run(env, ["ask", "--json", "--session", "question", ...model, "Can you expand?"]);
    assert.equal(reply.code, 0, reply.err);
    assert.ok(requests[1].messages.some((message) => message.content === "Explain this"));
    assert.equal(JSON.parse(reply.out.trim().split("\n").at(-1)).type, "result");

    const draft = await run(env, ["work", "--json", "--session", "project", "--folder", folder, ...model, "Draft project change"]);
    assert.equal(draft.code, 3, draft.err);
    const events = draft.out.trim().split("\n").map(JSON.parse);
    assert.deepEqual(events.find((event) => event.type === "review-ready")?.files, [{ path: "sample.txt", change: "changed" }]);
    assert.equal(await readFile(target, "utf8"), "Original text.");
    assert.ok(!requests[2].tools.some((tool) => tool.function.name === "run_command"));
    const saved = await run(env, ["sessions", "--json"]);
    assert.equal(JSON.parse(saved.out).sessions.find((item) => item.id === "project").pending, 1);
    assert.doesNotMatch(await readFile(path.join(home, "sessions", "project.json"), "utf8"), /temporary-test-key/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(tmp, { recursive: true, force: true });
  }
});
