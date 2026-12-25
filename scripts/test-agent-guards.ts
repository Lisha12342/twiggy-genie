/**
 * Tests Genie's code-level guards WITHOUT calling a real AI model.
 * A scripted fake model tries to misbehave (place the order in the same turn as the preview,
 * or without a "yes"), and we check that the guards block it.
 *
 * Needs the dev server running:  npm run dev   then   npx tsx scripts/test-agent-guards.ts
 */
import { MockLanguageModelV4 } from "ai/test";
import type { UIMessage } from "ai";
import { runGenieOnce } from "../src/lib/agent";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };

/** A fake model that plays back a fixed list of steps (tool calls or text). */
function scripted(steps: Array<{ tool: string; input: object } | { text: string }>) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const s = steps[Math.min(i++, steps.length - 1)];
      if ("text" in s) return { content: [{ type: "text", text: s.text }], finishReason: { unified: "stop", raw: "stop" }, usage, warnings: [] } as any;
      return {
        content: [{ type: "tool-call", toolCallId: `c${i}`, toolName: s.tool, input: JSON.stringify(s.input) }],
        finishReason: { unified: "tool-calls", raw: "tool_calls" },
        usage,
        warnings: [],
      } as any;
    },
  });
}

const msg = (role: "user" | "assistant", text: string): UIMessage => ({ id: Math.random().toString(36), role, parts: [{ type: "text", text }] });

async function main() {
  const { token, user } = await (await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" }) })).json();
  let fails = 0;
  const check = (name: string, ok: boolean, extra?: unknown) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}`, ok ? "" : JSON.stringify(extra).slice(0, 400)); };

  // Turn 1: model searches, adds, previews and then TRIES to place in the same turn.
  const menu = await (await fetch(`${BASE}/api/restaurants/R001/menu`, { headers: { authorization: `Bearer ${token}` } })).json();
  const dish = menu.dishes[0].id;
  const t1 = await runGenieOnce({
    user, token, baseUrl: BASE, messages: [msg("user", "order something from Chaat Hub 1")],
    model: scripted([
      { tool: "search_restaurants", input: { query: "Chaat Hub" } },
      { tool: "add_to_cart", input: { dish_id: dish } },
      { tool: "preview_order", input: {} },
      { tool: "place_order", input: { confirmation_id: "PLACEHOLDER" } },
      { text: "Here is your preview. Shall I place it?" },
    ]),
  });
  const names = t1.toolCalls.map((c) => c.tool);
  check("agent used MCP tools", names.includes("search_restaurants") && names.includes("add_to_cart"), names);
  const placeAttempt = t1.toolCalls.find((c) => c.tool === "place_order");
  check("place_order in same turn as preview is BLOCKED", JSON.stringify(placeAttempt?.output).includes("BLOCKED"), placeAttempt);
  const conf = t1.toolCalls.find((c) => c.tool === "preview_order")?.output as any;
  const confId = conf?.structuredContent?.confirmation_id ?? JSON.parse(conf?.content?.[0]?.text ?? "{}").confirmation_id;
  check("preview returned a confirmation id", !!confId, conf);

  // Turn 2: user says something that is NOT a yes -> place_order must be blocked.
  const t2 = await runGenieOnce({
    user, token, baseUrl: BASE, messages: [msg("user", "hmm, what is the eta?")],
    model: scripted([{ tool: "place_order", input: { confirmation_id: confId } }, { text: "ok" }]),
  });
  check("place_order without a 'yes' is BLOCKED", JSON.stringify(t2.toolCalls[0]?.output).includes("BLOCKED"), t2.toolCalls);

  // Turn 3: user says yes -> order goes through.
  const t3 = await runGenieOnce({
    user, token, baseUrl: BASE, messages: [msg("user", "yes")],
    model: scripted([{ tool: "place_order", input: { confirmation_id: confId } }, { text: "Ordered!" }]),
  });
  const out = JSON.stringify(t3.toolCalls[0]?.output);
  check("place_order after 'yes' succeeds", out.includes("PLACED") && !out.includes("BLOCKED"), t3.toolCalls);
  check("usage/latency/cost reported", t3.usage.inputTokens > 0 && t3.latencyMs > 0 && t3.costUsd >= 0, t3);

  console.log(fails ? `\n${fails} failed` : "\nall passed");
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
