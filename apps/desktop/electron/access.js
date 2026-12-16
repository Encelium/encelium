// Access to the Encelium model: the gateway's address and the person's invite code.
// The code is encrypted with Windows DPAPI (safeStorage) and never sent to the window.
import { app, ipcMain, safeStorage } from "electron";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { hostname, userInfo } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { deriveMachineKey, testConnection } from "@encelium/agent-core";

/** The gateway address the app ships with, so people only need their invite code. */
export const DEFAULT_GATEWAY_URL = "https://model.encelium.space/v1";

const file = () => path.join(app.getPath("userData"), "access.json");
let state = {}; // { gatewayUrl, code: base64 (encrypted), model? }

const encrypt = (text) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text).toString("base64") : null);
const decrypt = (b64) => { try { return safeStorage.decryptString(Buffer.from(b64, "base64")); } catch { return undefined; } };
const clean = (url) => String(url ?? "").trim().replace(/\/+$/, "");

async function save(next) {
  try {
    await mkdir(path.dirname(file()), { recursive: true });
    await writeFile(file(), JSON.stringify(next, null, 2));
  } catch { return false; }
  state = next;
  return true;
}

// ── First-run self-registration ─────────────────────────────────────
// No invite code handed over by hand: the first run derives a key from this machine's UIDs
// (the registry's MachineGuid, the computer name, the user) and registers it with the
// gateway, which names it after the connecting IP and the computer name in the admin panel.
const regQuery = promisify(execFile);
const machineKeyParts = async () => {
  const parts = [hostname(), userInfo().username];
  try {
    const { stdout } = await regQuery("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"], { windowsHide: true, timeout: 4000 });
    const guid = stdout.match(/MachineGuid\s+REG_SZ\s+(\S+)/)?.[1];
    if (guid) parts.unshift(guid);
  } catch { /* not Windows or blocked: hostname + username still identify the machine */ }
  return parts;
};

let autoRegistered = null; // runs once per app start
const autoRegister = () => autoRegistered ??= (async () => {
  const url = state.gatewayUrl || DEFAULT_GATEWAY_URL;
  if (state.code || url !== DEFAULT_GATEWAY_URL) return; // a saved code or a custom endpoint: manual flow
  try {
    const key = deriveMachineKey(await machineKeyParts());
    const res = await fetch(`${url}/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, host: hostname() }), signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return; // registration closed or unreachable: the invite-code screen is the fallback
    const enc = encrypt(key);
    if (enc) await save({ gatewayUrl: url, code: enc, model: "encelium" });
  } catch { /* offline: retried on the next app start */ }
})();

/** Pick the model to ask the gateway for: ours by name, else whatever it serves. */
const pickModel = (models) => models.find((id) => /encelium/i.test(id)) ?? models[0] ?? "encelium";

/** The connection to the Encelium model, or null if there's no invite code yet. */
export function enceliumConnection() {
  const url = state.gatewayUrl || DEFAULT_GATEWAY_URL;
  const code = state.code ? decrypt(state.code) : undefined;
  if (!url || !code) return null;
  return { protocol: "openai", baseUrl: url, apiKey: code, model: state.model || "encelium", usageInStream: true };
}

export async function initAccess() {
  try { state = JSON.parse(await readFile(file(), "utf8")); } catch { state = {}; }

  // Saved before the model name was stored: ask the gateway once what it serves, so an
  // older gateway (which lists a different model id) keeps working without any re-setup.
  if (state.code && !state.model && state.gatewayUrl) {
    const test = await testConnection({ protocol: "openai", baseUrl: state.gatewayUrl, apiKey: decrypt(state.code) });
    if (test.ok) await save({ ...state, model: pickModel(test.models) });
  }

  void autoRegister(); // first run: no invite code, the machine registers itself

  ipcMain.handle("access:get", async () => {
    await autoRegistered; // so the first read reflects a registration that just succeeded
    return {
      connected: !!enceliumConnection(),
      gatewayUrl: state.gatewayUrl || DEFAULT_GATEWAY_URL,
      builtInAddress: !!DEFAULT_GATEWAY_URL,
    };
  });

  // Check the code against the gateway, then keep it.
  ipcMain.handle("access:connect", async (_e, { gatewayUrl, code }) => {
    const url = clean(gatewayUrl) || DEFAULT_GATEWAY_URL;
    const key = String(code ?? "").trim();
    if (!/^https?:\/\/\S+$/i.test(url)) return { ok: false, reason: "bad-address" };
    if (!key) return { ok: false, reason: "no-key" };
    const test = await testConnection({ protocol: "openai", baseUrl: url, apiKey: key });
    if (!test.ok) return { ok: false, reason: test.reason };
    const enc = encrypt(key);
    if (!enc) return { ok: false, reason: "no-encryption" };
    return (await save({ gatewayUrl: url, code: enc, model: pickModel(test.models) })) ? { ok: true } : { ok: false, reason: "not-saved" };
  });

  ipcMain.handle("access:disconnect", async () => ((await save({ gatewayUrl: state.gatewayUrl })) ? { ok: true } : { ok: false, reason: "not-saved" }));

  // Sign in for the higher quota tier (Google, or an emailed code). The token that
  // comes back replaces the invite key; against the local simulator this works
  // without a domain, against the real gateway once it has HTTPS.
  //   { method: "google" } | { method: "email-start", email } | { method: "email-verify", email, code }
  const authRoot = () => (state.gatewayUrl || DEFAULT_GATEWAY_URL).replace(/\/v1\/?$/, "");
  const keepToken = async (token) => {
    const test = await testConnection({ protocol: "openai", baseUrl: state.gatewayUrl || DEFAULT_GATEWAY_URL, apiKey: token });
    if (!test.ok) return { ok: false, reason: test.reason };
    const enc = encrypt(token);
    if (!enc) return { ok: false, reason: "no-encryption" };
    return (await save({ gatewayUrl: state.gatewayUrl || DEFAULT_GATEWAY_URL, code: enc, model: pickModel(test.models) })) ? { ok: true } : { ok: false, reason: "not-saved" };
  };

  ipcMain.handle("access:signin", async (_e, input) => {
    const root = authRoot();
    if (!root) return { ok: false, reason: "bad-address" };
    try {
      if (input?.method === "google") {
        const res = await fetch(`${root}/auth/google`, { signal: AbortSignal.timeout(15000) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.token) return { ok: false, reason: "bad-response", detail: body?.error?.message ?? "" };
        return keepToken(body.token);
      }
      if (input?.method === "email-start") {
        const res = await fetch(`${root}/auth/start`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: String(input.email ?? "").trim() }),
          signal: AbortSignal.timeout(15000),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return { ok: false, reason: "bad-email", detail: body?.error?.message ?? "" };
        // devCode only exists on the local simulator, so testing needs no mailbox.
        return { ok: true, devCode: body.devCode };
      }
      if (input?.method === "email-verify") {
        const q = new URLSearchParams({ email: String(input.email ?? "").trim(), code: String(input.code ?? "").trim() });
        const res = await fetch(`${root}/auth/verify?${q}`, { signal: AbortSignal.timeout(15000) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.token) return { ok: false, reason: "bad-code", detail: body?.error?.message ?? "" };
        return keepToken(body.token);
      }
      return { ok: false, reason: "bad-method" };
    } catch {
      return { ok: false, reason: "no-network" };
    }
  });

  // Today's use, for the "energy" bar: { requestsToday, requestLimit, resetsAt, tier?, offer? } or null.
  ipcMain.handle("access:usage", async () => {
    const conn = enceliumConnection();
    if (!conn) return null;
    try {
      const res = await fetch(`${conn.baseUrl}/usage`, { headers: { authorization: `Bearer ${conn.apiKey}` }, signal: AbortSignal.timeout(8000) });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  });
}
