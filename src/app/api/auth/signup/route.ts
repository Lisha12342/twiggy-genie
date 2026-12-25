import { createToken, createUser } from "@/lib/auth";
import { json, readJson, errorResponse, cookie } from "@/lib/http";

export const runtime = "nodejs";

/** POST /api/auth/signup  {email, password, name, diet, allergens, city, address, budget} */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");
    if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: { code: "BAD_EMAIL", message: "Enter a valid email." } }, 400);
    if (password.length < 6) return json({ error: { code: "WEAK_PASSWORD", message: "Password must be at least 6 characters." } }, 400);
    let user;
    try {
      user = await createUser(email, password, body);
    } catch {
      return json({ error: { code: "EMAIL_TAKEN", message: "An account with this email already exists." } }, 409);
    }
    const token = await createToken(user.id);
    return json({ user }, 200, { "set-cookie": cookie(token) });
  } catch (err) {
    return errorResponse(err);
  }
}
