import { previewOrder } from "@/lib/commerce";
import { readJson, withUser } from "@/lib/http";

export const runtime = "nodejs";

/** POST /api/orders/preview {max_total?} -> {confirmation_id, total, ...} */
export const POST = (req: Request) => withUser(req, async (user) => previewOrder(user, await readJson(req)));
