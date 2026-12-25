/**
 * POST /api/agent/run  (Bearer token)  {messages: UIMessage[]}
 * Runs Genie once without streaming. Used by scripts/eval.ts so evals test the real agent end to end.
 */
import { runGenieOnce } from "@/lib/agent";
import { tokenFromRequest, userFromToken } from "@/lib/auth";
import { json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const token = tokenFromRequest(req);
  const user = await userFromToken(token);
  if (!user || !token) return json({ error: { code: "UNAUTHORIZED", message: "Send a Bearer token." } }, 401);
  const { messages } = await readJson(req);
  if (!Array.isArray(messages)) return json({ error: { code: "BAD_REQUEST", message: "messages[] required" } }, 400);
  try {
    return json(await runGenieOnce({ user, token, baseUrl: new URL(req.url).origin, messages }));
  } catch (err: any) {
    console.error(err);
    return json({ error: { code: "AGENT_ERROR", message: String(err?.message ?? err).slice(0, 300) } }, 502);
  }
}
