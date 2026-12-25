import { createToken, findUserForLogin } from "@/lib/auth";
import { json, readJson, errorResponse, cookie } from "@/lib/http";

export const runtime = "nodejs";

/** POST /api/auth/login  {email, password} -> sets the login cookie */
export async function POST(req: Request) {
  try {
    const { email, password } = await readJson(req);
    const user = await findUserForLogin(String(email ?? ""), String(password ?? ""));
    if (!user) return json({ error: { code: "BAD_LOGIN", message: "Wrong email or password." } }, 401);
    const token = await createToken(user.id);
    return json({ user }, 200, { "set-cookie": cookie(token) });
  } catch (err) {
    return errorResponse(err);
  }
}
