/** Small helpers shared by the REST API routes. */
import { CommerceError } from "./commerce";
import { userFromRequest, COOKIE_NAME, type User } from "./auth";

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
}

export function errorResponse(err: unknown) {
  if (err instanceof CommerceError) return json({ error: { code: err.code, message: err.message } }, err.status);
  console.error(err);
  return json({ error: { code: "INTERNAL", message: "Something went wrong." } }, 500);
}

/** Runs a handler only for a logged-in user (cookie or Bearer token). */
export async function withUser(req: Request, fn: (user: User) => Promise<unknown>) {
  try {
    const user = await userFromRequest(req);
    if (!user) return json({ error: { code: "UNAUTHORIZED", message: "Log in or send a Bearer token." } }, 401);
    return json(await fn(user));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function readJson(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/** The login cookie: httpOnly so page JavaScript can't read it. */
export function cookie(token: string) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure}`;
}
