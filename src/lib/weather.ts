/**
 * Weather-based suggestions (bonus).
 *
 * Live weather for the user's city from Open-Meteo (free, no API key).
 * - Cached for 15 minutes per city, so Genie doesn't call it on every message.
 * - 2.5 s timeout. If the weather service is slow or down we simply skip
 *   weather (returns null): ordering must never break because of it.
 * - Weather only changes SUGGESTIONS. It never overrides diet, allergens or budget.
 */
import { CITY_CENTERS } from "./geo";

export interface Weather {
  city: string;
  tempC: number;
  condition: "rain" | "storm" | "clear" | "cloudy" | "fog";
}

/** WMO weather codes (used by Open-Meteo) -> a simple condition. */
export function conditionFromCode(code: number): Weather["condition"] {
  if (code >= 95) return "storm";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code <= 1) return "clear";
  return "cloudy";
}

/** Turn the weather into a food idea that matches our restaurant cuisines. */
export function weatherIdea(w: Weather): { label: string; ideas: string; chip: string } {
  const where = `in ${w.city}`;
  if (w.condition === "rain" || w.condition === "storm")
    return { label: `${w.condition === "storm" ? "stormy" : "raining"} ${where}, ${w.tempC}°C`, ideas: "something hot and comforting: Street Food snacks, a hot Biryani or spicy Chinese", chip: `It's raining ${where} 🌧️ suggest something hot` };
  if (w.tempC >= 32)
    return { label: `hot ${where}, ${w.tempC}°C`, ideas: "something light and cooling: Healthy bowls, South Indian curd rice or Desserts", chip: `It's ${w.tempC}°C ${where} ☀️ suggest something light` };
  if (w.tempC <= 18)
    return { label: `cold ${where}, ${w.tempC}°C`, ideas: "something warm: hot Biryani, North Indian curries or soup", chip: `It's chilly ${where} 🧣 suggest something warm` };
  return { label: `pleasant ${where}, ${w.tempC}°C`, ideas: "anything goes; follow the time of day", chip: `Nice weather ${where} 🌤️ what should I eat?` };
}

const cache = new Map<string, { at: number; w: Weather | null }>();
const TTL_MS = 15 * 60_000;

export async function getWeather(city: string): Promise<Weather | null> {
  if (process.env.WEATHER_DISABLED === "1") return null;
  const center = CITY_CENTERS[city];
  if (!center) return null;
  const hit = cache.get(city);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.w;
  let w: Weather | null = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}&current=temperature_2m,weather_code`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data: any = await res.json();
      const t = data?.current?.temperature_2m, code = data?.current?.weather_code;
      if (typeof t === "number" && typeof code === "number") w = { city, tempC: Math.round(t), condition: conditionFromCode(code) };
    }
  } catch {
    w = null; // weather is optional
  }
  cache.set(city, { at: Date.now(), w });
  return w;
}
