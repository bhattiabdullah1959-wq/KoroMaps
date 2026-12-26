/**
 * Phone battery fallback for browsers without the Web Battery Status API,
 * notably iOS Safari. A driver can pick a preset in the Safety sheet; it is
 * kept in localStorage and overrides the browser reading when set.
 */

export const BATTERY_PRESET_KEY = 'michi.battery.preset.v1';
/** Fired on window when the preset changes in this tab, so the sheet can refresh. */
export const BATTERY_PRESET_EVENT = 'michi:battery-preset';

export type BatteryPreset = {
  /** Percent 0-100, or null to use the browser Battery Status API when present. */
  value: number | null;
  label: string;
};

export const BATTERY_PRESETS: readonly BatteryPreset[] = [
  { value: null, label: 'Auto (browser)' },
  { value: 10, label: 'Low (<20%)' },
  { value: 20, label: '20%' },
  { value: 50, label: '50%' },
  { value: 100, label: '100%' },
];

function clampPct(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

function normalizePct(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return clampPct(value);
}

/** The saved manual preset, or null when the browser value should be used. */
export function readManualBatteryPct(): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BATTERY_PRESET_KEY);
    if (raw == null || raw.trim() === '') return null;
    return normalizePct(Number(raw));
  } catch {
    return null;
  }
}

/** Saves a manual preset (0-100, rounded and clamped), or removes it with null/auto. */
export function writeManualBatteryPct(pct: number | null): void {
  const value = normalizePct(pct);
  try {
    if (typeof localStorage !== 'undefined') {
      if (value === null) localStorage.removeItem(BATTERY_PRESET_KEY);
      else localStorage.setItem(BATTERY_PRESET_KEY, String(value));
    }
  } catch {
    // Private mode or full storage: the preset still applies in this tab through the event.
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BATTERY_PRESET_EVENT, { detail: { pct: value } }));
    }
  } catch {
    // No window (tests or workers): nothing to notify.
  }
}

/**
 * Chooses the battery percentage to share: a manual preset wins when set,
 * otherwise the browser reading when valid, otherwise null (not known).
 */
export function resolveBatteryPct(
  browserPct: number | null | undefined,
  manualPct: number | null,
): number | null {
  return normalizePct(manualPct) ?? normalizePct(browserPct);
}

/** Short text for battery labels: "50%" or "Not known". */
export function batteryLabel(pct: number | null | undefined): string {
  const value = normalizePct(pct);
  return value == null ? 'Not known' : `${value}%`;
}
