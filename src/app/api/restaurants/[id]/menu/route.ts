import { getMenu } from "@/lib/commerce";
import { withUser } from "@/lib/http";

export const runtime = "nodejs";

/** GET /api/restaurants/R001/menu */
export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  withUser(req, async (user) => {
    const { id } = await ctx.params;
    const p = new URL(req.url).searchParams;
    return getMenu(user, id, { include_unsuitable: p.get("include_unsuitable") === "true" });
  });
