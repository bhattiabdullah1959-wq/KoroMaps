/**
 * Which map layers are switched on. Saved under the internal key `michi-layers-v1`
 * (kept with the michi prefix so the saved-data convention does not change).
 * All three are on at first run: contours and shading show the shape of the land,
 * and 4WD track colours warn where it gets rough.
 */
export type LayerPrefs = {
  tracks4wd: boolean;
  contours: boolean;
  hillshade: boolean;
};

export const LAYER_PREFS_KEY = 'michi-layers-v1';

export const DEFAULT_LAYER_PREFS: LayerPrefs = { tracks4wd: true, contours: true, hillshade: true };

export function parseLayerPrefs(raw: string | null): LayerPrefs {
  if (!raw) return { ...DEFAULT_LAYER_PREFS };
  try {
    const data = JSON.parse(raw) as Partial<LayerPrefs> | null;
    if (!data || typeof data !== 'object') return { ...DEFAULT_LAYER_PREFS };
    return {
      tracks4wd: typeof data.tracks4wd === 'boolean' ? data.tracks4wd : DEFAULT_LAYER_PREFS.tracks4wd,
      contours: typeof data.contours === 'boolean' ? data.contours : DEFAULT_LAYER_PREFS.contours,
      hillshade: typeof data.hillshade === 'boolean' ? data.hillshade : DEFAULT_LAYER_PREFS.hillshade,
    };
  } catch {
    return { ...DEFAULT_LAYER_PREFS };
  }
}

export function loadLayerPrefs(): LayerPrefs {
  try {
    return parseLayerPrefs(globalThis.localStorage?.getItem(LAYER_PREFS_KEY) ?? null);
  } catch {
    return { ...DEFAULT_LAYER_PREFS };
  }
}

export function saveLayerPrefs(prefs: LayerPrefs): void {
  try {
    globalThis.localStorage?.setItem(LAYER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}
