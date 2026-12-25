import { COOKIE_NAME, revokeToken, tokenFromRequest } from "@/lib/auth";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const token = tokenFromRequest(req);
  if (token) await revokeToken(token);
  return json({ ok: true }, 200, { "set-cookie": `${COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0` });
}
