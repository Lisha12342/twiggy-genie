/**
 * Location + delivery time (ETA).
 *
 * ETA = dish prep time + travel time.
 * Travel time = distance (km, "as the crow flies" using the haversine formula)
 *               / rider speed (20 km/h), rounded up to whole minutes.
 *
 * Simplification: a user's location is the centre of their city
 * (we don't geocode street addresses). Documented in ARCHITECTURE.md.
 */
export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};
export const CITIES = Object.keys(CITY_CENTERS);
export const RIDER_SPEED_KMH = 20;

export function normalizeCity(city: unknown): string {
  const s = String(city ?? "").trim().toLowerCase();
  const aliases: Record<string, string> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai" };
  if (aliases[s]) return aliases[s];
  return CITIES.find((c) => c.toLowerCase() === s) ?? "Bengaluru";
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371; // Earth radius in km
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  return Math.ceil((haversineKm(from, to) / RIDER_SPEED_KMH) * 60);
}

export function etaMinutes(prepMinutes: number, restaurant: { lat: number; lng: number }, city: string): number {
  return prepMinutes + travelMinutes(restaurant, CITY_CENTERS[normalizeCity(city)]);
}
