import { searchRestaurants } from "@/lib/commerce";
import { withUser } from "@/lib/http";

export const runtime = "nodejs";

/** GET /api/restaurants?query=&cuisine=&veg_only=&max_price=&min_rating=&max_eta_minutes=&min_spice=&max_spice=&avoid_allergens=a,b */
export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const p = new URL(req.url).searchParams;
    const num = (k: string) => (p.get(k) ? Number(p.get(k)) : undefined);
    return searchRestaurants(user, {
      query: p.get("query") ?? undefined,
      cuisine: p.get("cuisine") ?? undefined,
      veg_only: p.get("veg_only") === "true",
      max_price: num("max_price"),
      min_rating: num("min_rating"),
      max_eta_minutes: num("max_eta_minutes"),
      min_spice: num("min_spice"),
      max_spice: num("max_spice"),
      avoid_allergens: p.get("avoid_allergens")?.split(",").filter(Boolean),
      include_closed: p.get("include_closed") === "true",
      limit: num("limit"),
    });
  });
