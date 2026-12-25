import { addToCart, clearCart, viewCart } from "@/lib/commerce";
import { readJson, withUser } from "@/lib/http";

export const runtime = "nodejs";

/** GET cart, POST {dish_id, quantity, mode} to add/set, DELETE to empty. */
export const GET = (req: Request) => withUser(req, (user) => viewCart(user));
export const POST = (req: Request) => withUser(req, async (user) => addToCart(user, await readJson(req)));
export const DELETE = (req: Request) => withUser(req, (user) => clearCart(user));
