import type { ModelConnection } from "@encelium/agent-core";

const gateway = "https://model.encelium.space/v1";
export const defaultModel = "encelus";

export function modelSettings({ url, provider, model }: { url?: string; provider?: string; model?: string }): ModelConnection {
  const baseUrl = url ?? gateway;
  const endpoint = new URL(baseUrl);
  const protocol = provider ?? "openai";
  if (protocol !== "openai" && protocol !== "anthropic") throw new Error("Choose openai or anthropic for the provider.");
  if (!url && protocol !== "openai") throw new Error("The Encelium gateway uses the OpenAI protocol. Choose a custom endpoint for Anthropic.");
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(endpoint.hostname)))) {
    throw new Error("Use an HTTPS endpoint, or HTTP on localhost. Enter credentials separately.");
  }
  const apiKey = process.env[url ? "ENCELIUM_API_KEY" : "ENCELIUM_INVITE_CODE"]?.trim();
  return { protocol, baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, model: model?.trim() ?? (url ? "" : defaultModel), usageInStream: !url };
}

export function requireModel(connection: ModelConnection, interactive: boolean) {
  if (connection.usageInStream && !connection.apiKey) {
    throw new Error(interactive ? "Enter /connect to add your Encelium invite code."
      : "Set ENCELIUM_INVITE_CODE in this terminal first.");
  }
  if (!connection.model) throw new Error(interactive ? "Use /model ID to select a model." : "Specify --model ID for your custom endpoint.");
  return connection;
}

export function switchProvider(command: string): ModelConnection {
  if (command === "encelus") return modelSettings({});
  const [provider, url, model, ...rest] = command.split(/\s+/);
  if (!(provider === "openai" || provider === "anthropic") || !url || !model || rest.length) {
    throw new Error("Use /provider encelus or /provider openai|anthropic URL MODEL.");
  }
  // A change of endpoint never carries a key from a different provider.
  return { ...modelSettings({ provider, url, model }), apiKey: undefined };
}
