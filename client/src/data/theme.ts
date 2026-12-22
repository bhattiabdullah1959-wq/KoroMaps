/**
 * Light and dark themes. "Auto" follows the device's colour setting.
 * index.html runs a tiny inline copy of these rules before the first paint, so a
 * saved dark theme never flashes light while the app bundle loads; keep the two in step.
 */
export type ThemePref = 'auto' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';

export const THEME_KEY = 'michi.theme';
const THEME_COLOURS: Record<EffectiveTheme, string> = { light: '#F2EFE7', dark: '#0E141B' };

export function loadThemePref(): ThemePref {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): EffectiveTheme {
  if (pref === 'auto') return systemDark ? 'dark' : 'light';
  return pref;
}

/** Puts the theme on the document root and keeps the browser bar in step. */
export function applyTheme(theme: EffectiveTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOURS[theme]);
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false;
}
