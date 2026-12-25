import { trackOrder } from "@/lib/commerce";
import { withUser } from "@/lib/http";

export const runtime = "nodejs";

export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  withUser(req, async (user) => trackOrder(user, (await ctx.params).id));
