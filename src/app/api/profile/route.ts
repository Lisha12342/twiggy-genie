import { updateProfile } from "@/lib/auth";
import { readJson, withUser } from "@/lib/http";

export const runtime = "nodejs";

/** GET /api/profile -> current user.  PUT /api/profile {name, diet, allergens, city, address, budget} */
export const GET = (req: Request) => withUser(req, async (user) => ({ user }));
export const PUT = (req: Request) =>
  withUser(req, async (user) => ({ user: await updateProfile(user.id, { ...user, ...(await readJson(req)) }) }));
