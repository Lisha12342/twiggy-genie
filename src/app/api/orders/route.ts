import { listOrders, placeOrder } from "@/lib/commerce";
import { readJson, withUser } from "@/lib/http";

export const runtime = "nodejs";

/** GET my orders.  POST {confirmation_id, high_value_confirmed?} places the order. */
export const GET = (req: Request) => withUser(req, (user) => listOrders(user));
export const POST = (req: Request) => withUser(req, async (user) => placeOrder(user, await readJson(req)));
