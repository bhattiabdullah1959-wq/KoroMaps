import { isPhoneDisplay } from '../map/perf.ts';

/**
 * Which map layers are switched on. Saved under the internal key `michi-layers-v1`
 * (kept with the michi prefix so the saved-data convention does not change).
 * Desktop starts with all three on: contours and shading show the shape of the land,
 * and 4WD track colours warn where it gets rough. Phones start with all three off,
 * because drawing them every frame makes touch pan and pinch less smooth. A saved
 * choice always wins over these defaults.
 */
export type LayerPrefs = {
  tracks4wd: boolean;
  contours: boolean;
  hillshade: boolean;
};

export const LAYER_PREFS_KEY = 'michi-layers-v1';

export const DEFAULT_LAYER_PREFS: LayerPrefs = { tracks4wd: true, contours: true, hillshade: true };
export const PHONE_LAYER_PREFS: LayerPrefs = { tracks4wd: false, contours: false, hillshade: false };

/** First-run layer choices for a PC or a phone. */
export function defaultLayerPrefs(phone = false): LayerPrefs {
  return phone ? { ...PHONE_LAYER_PREFS } : { ...DEFAULT_LAYER_PREFS };
}

export function parseLayerPrefs(raw: string | null, phone = false): LayerPrefs {
  const defaults = defaultLayerPrefs(phone);
  if (!raw) return defaults;
  try {
    const data = JSON.parse(raw) as Partial<LayerPrefs> | null;
    if (!data || typeof data !== 'object') return defaults;
    return {
      tracks4wd: typeof data.tracks4wd === 'boolean' ? data.tracks4wd : defaults.tracks4wd,
      contours: typeof data.contours === 'boolean' ? data.contours : defaults.contours,
      hillshade: typeof data.hillshade === 'boolean' ? data.hillshade : defaults.hillshade,
    };
  } catch {
    return defaults;
  }
}

export function loadLayerPrefs(phone = isPhoneDisplay()): LayerPrefs {
  try {
    return parseLayerPrefs(globalThis.localStorage?.getItem(LAYER_PREFS_KEY) ?? null, phone);
  } catch {
    return defaultLayerPrefs(phone);
  }
}

export function saveLayerPrefs(prefs: LayerPrefs): void {
  try {
    globalThis.localStorage?.setItem(LAYER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}
