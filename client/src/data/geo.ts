/** Longitude, latitude — the order MapLibre and GeoJSON use. */
export type LngLat = [number, number];

const EARTH_RADIUS_M = 6_371_000;

/**
 * Browser position fixes are used at any accuracy. On a laptop or desktop the position
 * often comes from Wi-Fi and can be 100 m or more wide; a vague fix is still better than
 * none. A fix is rejected only when its numbers are missing or out of range.
 */
export function isUsableLocationFix(lat: number, lng: number, accuracyM?: number | null): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (lat === 0 && lng === 0) return false;
  if (accuracyM != null && !Number.isFinite(accuracyM)) return false;
  return true;
}

/**
 * Decides whether a new browser position fix replaces the one already shown.
 *
 * - The first fix is always used.
 * - A tighter fix (smaller accuracy radius) is always used, so the dot snaps from a
 *   vague Wi-Fi fix to a precise GPS fix, however small the shift.
 * - A vaguer fix moves the dot only when the dot lies outside the area that fix
 *   describes (the device moved); otherwise the tighter position is kept.
 * - Fixes of the same accuracy move the dot only after a real shift (15 m, or half
 *   the accuracy radius for a vague fix), so the dot stays still while it jitters.
 */
export function shouldUseLocationFix(
  prev: LngLat | null,
  prevAccuracyM: number | null | undefined,
  next: LngLat,
  accuracyM: number | null | undefined,
): boolean {
  if (!prev) return true;
  const moved = metresBetween(prev, next);
  const known = (m: number | null | undefined): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0;
  const acc = known(accuracyM) ? accuracyM : null;
  const prevAcc = known(prevAccuracyM) ? prevAccuracyM : null;
  if (acc != null && prevAcc != null) {
    if (acc < prevAcc) return true;
    if (acc > prevAcc) return moved > acc && moved >= 15;
    return moved >= Math.max(15, acc / 2);
  }
  return moved >= Math.max(15, (acc ?? 0) / 2);
}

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

/** "850 m", "12.4 km", "548 km" — 10 m steps under 1 km, one decimal under 100 km, whole km above. */
export function formatDistance(m: number): string {
  if (m < 1000) {
    // Keep the switch to km at the point where a rounded metre value would read 1000 m.
    const rounded = Math.round(m / 10) * 10;
    if (rounded < 1000) return `${rounded} m`;
  }
  const km = m / 1000;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Driving time from road speeds: "about 8 min", "about 1 h 20 min". */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 min';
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

/**
 * A round scale-bar length for a map drawn at `metresPerPx`: the largest 1-2-5
 * step that fits in `maxPx`, with its width in pixels.
 */
export function scaleBar(metresPerPx: number, maxPx = 96): { metres: number; width: number; label: string } {
  if (!Number.isFinite(metresPerPx) || metresPerPx <= 0) return { metres: 0, width: 0, label: '' };
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];
  let metres = steps[0];
  for (const step of steps) {
    if (step / metresPerPx <= maxPx) metres = step;
    else break;
  }
  const width = Math.max(1, Math.round(metres / metresPerPx));
  const label = metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;
  return { metres, width, label };
}

/** CSS rotation for a compass needle when the map is turned by `bearing` degrees. */
export function compassAngle(bearing: number): number {
  return (360 - (bearing % 360)) % 360;
}
