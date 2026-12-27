import { activeRegion, regionFile } from './region.ts';

/**
 * Where the app is served from. A built copy can live at the host root ("/") or in
 * a folder under it ("/app/"). Data and API paths are resolved against the folder the
 * page was loaded from, so one build works in both places. Plain Node tests have no
 * document and get "/", which leaves every path as it was.
 */
export const APP_BASE: string = (() => {
  if (typeof document === 'undefined' || !document.baseURI) return '/';
  try {
    const path = new URL(document.baseURI).pathname;
    return path.endsWith('/') ? path : `${path.slice(0, path.lastIndexOf('/') + 1)}`;
  } catch {
    return '/';
  }
})();

/**
 * Joins the app folder with a path written from the host root ("/" or "/fixtures/x").
 * Victoria fixture paths (/fixtures/victoria-…) point at the active region's pack, so
 * the same code loads the ACT files when the ACT is the chosen region.
 */
export function appUrl(path: string): string {
  return APP_BASE + regionFile(path, activeRegion.id).replace(/^\/+/, '');
}
