import { test } from "node:test";
import assert from "node:assert/strict";

test("machine keys: deterministic, in the shared format, distinct per machine", async () => {
  const { deriveMachineKey, MACHINE_KEY_PATTERN } = await import("../src/machine-key.ts");
  const a = deriveMachineKey(["b0f8d3a1-…machine-guid…", "DESKTOP-ABC", "rango"]);
  assert.equal(a, deriveMachineKey(["b0f8d3a1-…machine-guid…", "DESKTOP-ABC", "rango"]), "same machine → same key");
  assert.match(a, MACHINE_KEY_PATTERN);
  assert.notEqual(a, deriveMachineKey(["another-guid", "DESKTOP-ABC", "rango"]), "another machine → another key");
  assert.notEqual(a, deriveMachineKey(["b0f8d3a1-…machine-guid…", "DESKTOP-ABC", "other-user"]), "another user on the machine → another key");
});
