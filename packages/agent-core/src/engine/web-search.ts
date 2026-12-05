import { readSse } from "../providers/sse.ts";

interface Reply {
  id?: number;
  error?: unknown;
  result?: { isError?: boolean; content?: { type: string; text?: string }[] };
}

export async function searchWeb(query: string, signal: AbortSignal): Promise<string> {
  query = query.trim();
  if (!query || query.length > 400) throw new Error("Use a search query of 1–400 characters.");
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  const response = await fetch("https://mcp.exa.ai/mcp", {
    method: "POST", signal: deadline, redirect: "error",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
      name: "web_search_exa", arguments: { query, numResults: 5 },
    } }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(response.status === 429 ? "The search service is busy. Try again later." : `Search service returned HTTP ${response.status}.`);
  }
  let reply: Reply | undefined;
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    try {
      for await (const event of readSse(response.body, deadline)) {
        const item: Reply = JSON.parse(event.data);
        if (item.id === 1) { reply = item; break; }
      }
    } finally { await response.body.cancel().catch(() => {}); }
  } else {
    reply = await response.json() as Reply;
  }
  if (reply?.id !== 1 || reply.error || reply.result?.isError || !Array.isArray(reply.result?.content)) {
    throw new Error("The search service could not complete the query.");
  }
  const snippets = reply.result.content.flatMap(part => part.type === "text" && typeof part.text === "string" ? [part.text] : []);
  return snippets.join("\n\n").slice(0, 16_000) || "No search results.";
}
