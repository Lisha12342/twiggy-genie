import { cancelOrder } from "@/lib/commerce";
import { withUser } from "@/lib/http";

export const runtime = "nodejs";

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  withUser(req, async (user) => cancelOrder(user, (await ctx.params).id));
