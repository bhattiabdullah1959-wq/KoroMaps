/**
 * Phone display limits that keep the web map smooth.
 *
 * A phone often has a 2x or 3x screen ratio but a much weaker graphics chip than
 * a PC. Capping the map canvas ratio draws the same map view with fewer pixels,
 * while page text and controls stay at the phone's full sharpness.
 */
export const PHONE_MAX_SHORT_SIDE = 600;
export const PHONE_MAX_PIXEL_RATIO = 1.5;

/** True for a phone-sized screen with touch or a coarse pointer (not a tablet or PC). */
export function isPhoneLike(width: number, height: number, coarsePointer: boolean): boolean {
  if (!coarsePointer) return false;
  const shortSide = Math.min(width, height);
  return Number.isFinite(shortSide) && shortSide > 0 && shortSide <= PHONE_MAX_SHORT_SIDE;
}

/** The canvas pixel ratio: phones are capped; other screens keep their native ratio. */
export function mapPixelRatio(deviceRatio: number, width: number, height: number, coarsePointer: boolean): number {
  const native = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  if (!isPhoneLike(width, height, coarsePointer)) return native;
  return Math.min(native, PHONE_MAX_PIXEL_RATIO);
}

function touchOrCoarsePointer(): boolean {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || (navigator.maxTouchPoints ?? 0) > 0;
}

/** True when the page is open on a phone-sized touch screen. */
export function isPhoneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  return isPhoneLike(window.innerWidth, window.innerHeight, touchOrCoarsePointer());
}

/** Pixel ratio to pass to the map on this screen. */
export function deviceMapPixelRatio(): number {
  if (typeof window === 'undefined') return 1;
  return mapPixelRatio(window.devicePixelRatio || 1, window.innerWidth, window.innerHeight, touchOrCoarsePointer());
}
