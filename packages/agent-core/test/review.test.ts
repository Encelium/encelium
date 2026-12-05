import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { applyFileReview, Checkpoints, FileReview } from "../src/index.ts";
import type { ToolContext } from "../src/engine/tools.ts";

test("review drafts changes without writing them and reads the staged content", async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "encelium-review-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const root = await realpath(fixture);
  await writeFile(path.join(root, "original.txt"), "Original");
  const review = new FileReview(root);
  const context: ToolContext = {
    workspace: review.workspace,
    checkpoints: new Checkpoints(root),
    language: "en",
    signal: new AbortController().signal,
    onPlan() {},
    async ensureCheckpoint() { assert.fail("A proposal must not create a workspace checkpoint"); },
  };
  await review.run("edit_file", { path: "original.txt", old_text: "Original", new_text: "Revised" }, context);
  await review.run("write_file", { path: "new.txt", content: "Draft" }, context);
  assert.equal((await review.run("read_file", { path: "original.txt" }, context)).output, "Revised");
  assert.equal(await readFile(path.join(root, "original.txt"), "utf8"), "Original");
  await assert.rejects(readFile(path.join(root, "new.txt")));
  assert.deepEqual(review.changes(), [
    { path: "original.txt", before: "Original", after: "Revised" },
    { path: "new.txt", before: null, after: "Draft" },
  ]);
  assert.equal((await review.run("run_command", {}, context)).isError, true);
});

test("review rejects parent paths and links to another folder", async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "encelium-review-boundary-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const root = path.join(await realpath(fixture), "project");
  const outside = path.join(fixture, "external");
  await Promise.all([mkdir(root), mkdir(outside)]);
  await symlink(outside, path.join(root, "link"), process.platform === "win32" ? "junction" : "dir");
  const { workspace } = new FileReview(root);
  await assert.rejects(workspace.resolve("../external/target.txt"));
  await assert.rejects(workspace.resolve("link/target.txt"));
});

test("applying a review keeps stale and unselected changes, and allows a reviewed inverse", async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "encelium-apply-review-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const root = await realpath(fixture);
  const target = path.join(root, "selected.txt");
  await writeFile(target, "Old");
  await writeFile(path.join(root, "stale.txt"), "Changed meanwhile");
  const fresh = { path: "selected.txt", before: "Old", after: "New" };
  const stale = { path: "stale.txt", before: "Old", after: "New" };
  const unselected = { path: "later.txt", before: null, after: "Later" };
  const result = await applyFileReview({ folder: root, root, files: [fresh, stale, unselected],
    selected: [fresh.path, stale.path], label: "Review" });
  assert.deepEqual(result.remaining, [stale, unselected]);
  assert.deepEqual(result.skipped, [stale.path]);
  assert.equal(await readFile(target, "utf8"), "New");
  const inverse = await applyFileReview({ folder: root, root, files: [{ ...fresh, before: "New", after: "Old" }],
    selected: [fresh.path], label: "Rewind" });
  assert.equal(inverse.changes.length, 1);
  assert.equal(await readFile(target, "utf8"), "Old");
});
