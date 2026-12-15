/** Longitude, latitude — the order MapLibre and GeoJSON use. */
export type LngLat = [number, number];

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres. Same formula as the iOS PlaceIndex and the original fixture. */
export function metresBetween(a: LngLat, b: LngLat): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(Math.max(0, s))));
}

/** "850 m", "12.4 km", "548 km" — one decimal under 100 km, whole km above. */
export function formatDistance(m: number): string {
  if (m < 950) return `${Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Driving time from road speeds: "about 8 min", "about 1 h 20 min". */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `about ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `about ${hours} h` : `about ${hours} h ${rest} min`;
}

/** Fuel prices are quoted in cents per litre in Australia: "228.9 c/L". */
export function formatCents(cents: number): string {
  return `${cents.toFixed(1)} c/L`;
}

/** Money in Australian dollars: "$94.30". */
export function formatAud(dollars: number): string {
  return `$${dollars.toFixed(2)}`;
}

/** The speed limits a drive passes through: "50, 60, 80, 100 km/h". */
export function formatSpeedLimits(limits: { kph: number }[]): string {
  if (limits.length === 0) return 'Not known';
  return `${limits.map((l) => l.kph).join(', ')} km/h`;
}
