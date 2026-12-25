/** POST /api/chat  - Genie chat (streaming). Uses the login cookie. */
import { streamGenie } from "@/lib/agent";
import { tokenFromRequest, userFromToken } from "@/lib/auth";
import { json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const token = tokenFromRequest(req);
  const user = await userFromToken(token);
  if (!user || !token) return json({ error: { code: "UNAUTHORIZED", message: "Please log in." } }, 401);
  const { messages } = await readJson(req);
  if (!Array.isArray(messages)) return json({ error: { code: "BAD_REQUEST", message: "messages[] required" } }, 400);
  return streamGenie({ user, token, baseUrl: new URL(req.url).origin, messages });
}
