import { withUser } from "@/lib/http";
import { getWeather, weatherIdea } from "@/lib/weather";

export const runtime = "nodejs";

/** GET /api/weather -> live weather for the user's city + a suggestion chip (null if unavailable). */
export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const w = await getWeather(user.city);
    return { weather: w, suggestion: w ? weatherIdea(w) : null };
  });
