import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { GatewayConfig } from "./config.ts";
import type { InviteKey, KeyStore } from "./keys.ts";
import path from "node:path";

const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Encelium administration</title>
<style>
body {font:15px system-ui,sans-serif;max-width:1100px;margin:40px auto;padding:0 20px;background:#f4f7fa;color:#0b1620}
section {background:white;border:1px solid #dce5ec;border-radius:12px;padding:20px;margin-bottom:16px;overflow:auto}
button,input {font:inherit;padding:7px 10px;margin:4px;border:1px solid #859ba9;border-radius:6px}
button {background:#eaf4f6;cursor:pointer} input[type=number] {width:100px}
table {border-collapse:collapse;width:100%} td,th {padding:8px;text-align:left;border-bottom:1px solid #dce5ec}
#status {min-height:1.5em;overflow-wrap:anywhere}
</style>
<h1>Encelium administration</h1>
<p id="status" role="status"></p>
<section>
<h2>Default limits</h2>
<form id="defaults">
<label>Anonymous requests per day <input id="anonymous" type="number" min="1" required></label>
<label>Signed-in requests per day <input id="signed" type="number" min="1" required></label>
<label><input id="login" type="checkbox"> Require sign-in</label>
<button>Save defaults</button>
</form>
</section>
<section>
<h2>Invite keys</h2>
<form id="create">
<label>Name <input id="name" maxlength="100" required></label>
<label>Email <input id="email" type="email"></label>
<label><input id="signedIn" type="checkbox"> Signed-in tier</label>
<button>Create key</button>
</form>
<table><thead><tr><th>Name</th><th>Email</th><th>Tier</th><th>Requests today</th><th>Login required</th><th>Actions</th></tr></thead><tbody id="keys"></tbody></table>
</section>
<script>
const byId = (id) => document.getElementById(id);
async function api(action) {
  const response = await fetch(action ? '/panel/api/action' : '/panel/api/state', action
    ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(action)}
    : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || 'Request failed');
  return result;
}
async function refresh() {
  const state = await api();
  byId('anonymous').value = state.anonymous;
  byId('signed').value = state.signed;
  byId('login').checked = state.requireLogin;
  const table = byId('keys');
  table.replaceChildren();
  for (const key of state.keys) {
    const row = table.insertRow();
    const signedIn = key.tier === 'signedIn';
    for (const value of [key.name, key.email || '', signedIn ? 'Signed in' : 'Anonymous', key.used + ' / ' + key.limit, key.requireLogin ? 'Yes' : 'No']) {
      row.insertCell().textContent = value;
    }
    const cell = row.insertCell();
    const button = (label, handler) => {
      const element = document.createElement('button');
      element.textContent = label;
      element.onclick = handler;
      cell.append(element);
    };
    button('Change tier', () => submit({action:'tier',name:key.name,value:!signedIn}));
    button('Toggle login', () => submit({action:'login',name:key.name,value:!key.requireLogin}));
    button(key.disabled ? 'Enable' : 'Disable', () => submit({action:'disable',name:key.name,value:!key.disabled}));
    button('Daily limit', () => {
      const value = prompt('Daily limit. Leave blank to use the tier default.', key.perDay ?? '');
      if (value !== null) submit({action:'limit',name:key.name,value:value.trim() ? Number(value) || 0 : null});
    });
  }
}
async function submit(action) {
  const status = byId('status');
  try {
    const result = action ? await api(action) : {};
    status.textContent = result.key ? 'Copy this invite key now. It is shown once. ' + result.key : action ? 'Saved.' : '';
    await refresh();
  } catch (error) {
    status.textContent = error.message;
  }
}
byId('defaults').onsubmit = (event) => {
  event.preventDefault();
  submit({action:'defaults',anonymous:byId('anonymous').valueAsNumber,signed:byId('signed').valueAsNumber,requireLogin:byId('login').checked});
};
byId('create').onsubmit = (event) => {
  event.preventDefault();
  submit({action:'create',name:byId('name').value,email:byId('email').value,signedIn:byId('signedIn').checked});
};
submit();
</script></html>`;

const hash = (value: string) => createHash("sha256").update(value).digest();
const validLimit = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export function authorizePanel(req: IncomingMessage, res: ServerResponse, password: string): boolean {
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("content-security-policy", "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  if (!password) {
    res.writeHead(404).end();
    return false;
  }
  const expected = "Basic " + Buffer.from("admin:" + password).toString("base64");
  if (timingSafeEqual(hash(req.headers.authorization ?? ""), hash(expected))) return true;
  res.writeHead(401, { "www-authenticate": 'Basic realm="Encelium administration"' }).end();
  return false;
}

type Defaults = { anonymous: number; signed: number; requireLogin: boolean };

export function createPanel(config: GatewayConfig, keys: KeyStore, usage: (name: string) => number, limit: (key: Omit<InviteKey, "hash">) => number) {
  const settingsFile = path.join(path.dirname(config.keysFile), "panel-settings.json");
  const current = (): Defaults => ({
    anonymous: config.tiers.anonymous.perDay,
    signed: config.tiers.signedIn.perDay,
    requireLogin: config.requireLogin,
  });
  function apply(defaults: Defaults) {
    config.tiers.anonymous.perDay = defaults.anonymous;
    config.tiers.signedIn.perDay = defaults.signed;
    config.requireLogin = defaults.requireLogin;
  }
  try {
    const saved = JSON.parse(readFileSync(settingsFile, "utf8"));
    if (validLimit(saved?.anonymous) && validLimit(saved.signed) && typeof saved.requireLogin === "boolean") apply(saved);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  return (req: IncomingMessage, res: ServerResponse, pathname: string, body: Record<string, unknown>) => {
    const json = (status: number, data: object) => {
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
    };
    const invalid = (message: string) => json(400, { error: { message } });
    if (req.method === "GET" && pathname === "/panel") {
      return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
    }
    if (req.method === "GET" && pathname === "/panel/api/state") {
      return json(200, { ...current(), keys: keys.list().map((key) => ({ ...key, used: usage(key.name), limit: limit(key) })) });
    }
    if (req.method !== "POST" || pathname !== "/panel/api/action") {
      return json(405, { error: { message: "Method not allowed." } });
    }

    if (body.action === "defaults") {
      if (!validLimit(body.anonymous) || !validLimit(body.signed) || typeof body.requireLogin !== "boolean") {
        return invalid("Enter positive whole-number limits and a login setting.");
      }
      const defaults = { anonymous: body.anonymous, signed: body.signed, requireLogin: body.requireLogin };
      writeFileSync(settingsFile + ".tmp", JSON.stringify(defaults), { mode: 0o600 });
      renameSync(settingsFile + ".tmp", settingsFile);
      apply(defaults);
      return json(200, { ok: true });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100 || name in Object.prototype) return invalid("Enter a valid key name.");
    if (body.action === "create") {
      if (keys.list().some((key) => key.name === name)) return invalid("A key already uses that name.");
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (email.length > 254) return invalid("Enter a shorter email address.");
      const key = keys.add(name, { email: email || undefined, tier: body.signedIn === true ? "signedIn" : "anonymous" });
      return json(200, { key });
    }

    let updated: boolean;
    switch (body.action) {
      case "tier":
      case "login":
      case "disable":
        if (typeof body.value !== "boolean") return invalid("Choose a valid setting.");
        if (body.action === "tier") updated = keys.set(name, { tier: body.value ? "signedIn" : "anonymous" });
        else if (body.action === "login") updated = keys.set(name, { requireLogin: body.value });
        else updated = keys.setDisabled(name, body.value);
        break;
      case "limit":
        if (body.value !== null && !validLimit(body.value)) return invalid("Enter a positive whole-number limit.");
        updated = keys.set(name, { perDay: body.value ?? undefined });
        break;
      default:
        return invalid("Unknown action.");
    }
    if (!updated) return json(404, { error: { message: "Key not found." } });
    return json(200, { ok: true });
  };
}
