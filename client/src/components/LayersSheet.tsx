import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { LayerPrefs } from '../data/layers';
import { TRACK_GRADE_LABEL } from '../data/tracks4wd';
import { CloseIcon } from './icons';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

type Props = {
  prefs: LayerPrefs;
  onChange: (next: LayerPrefs) => void;
  tracksStatus: LoadStatus;
  terrainStatus: LoadStatus;
  /** Elevation of the map centre when the layers panel opened, in metres. */
  elevationAtCentre: number | null;
  onRetryTracks?: () => void;
  onRetryTerrain?: () => void;
  onClose: () => void;
};

function statusLine(status: LoadStatus, what: string): string | null {
  if (status === 'loading') return `Loading ${what}…`;
  if (status === 'error') return `Could not load ${what}. Check the connection, then try again.`;
  return null;
}

/** Colours match trackGrade in client/src/map/style.ts (light theme). */
const GRADE_COLOUR: Record<number, string> = {
  0: '#9C8F79', 1: '#3F8F4F', 2: '#B58A2B', 3: '#DE7B1C', 4: '#CF3B2D', 5: '#7E1B1B',
};

/**
 * Map layers panel: switches for the 4WD track layer, contour lines and terrain
 * shading, with the track grade legend and the elevation under the map centre.
 */
export function LayersSheet({
  prefs, onChange, tracksStatus, terrainStatus, elevationAtCentre, onRetryTracks, onRetryTerrain, onClose,
}: Props) {
  const tracksNote = statusLine(tracksStatus, 'the 4WD track data');
  const terrainNote = statusLine(terrainStatus, 'the terrain data');
  const closeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const tracksSwitchRef = useRef<HTMLButtonElement>(null);
  const terrainSwitchRef = useRef<HTMLButtonElement>(null);
  const prevTracksStatus = useRef(tracksStatus);
  const prevTerrainStatus = useRef(terrainStatus);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  // Escape still closes the sheet when focus has fallen to the page body (for example
  // after clicking text in the sheet). An Escape from inside the sheet is handled by the
  // section and stopped there; while a dialog is open over the sheet, Escape closes only
  // the dialog.
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"], [role="dialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [onClose]);

  // "Try again" disappears as soon as the retry starts, which used to drop keyboard focus
  // on the page body. Move focus to the switch for that layer instead; if the retry fails
  // again, the error note and its Try again button come back below the switch.
  // The frame is not cancelled when the status changes again: a retry can fail or finish
  // within the same frame, and that must not leave focus on the page body.
  useEffect(() => {
    const was = prevTracksStatus.current;
    prevTracksStatus.current = tracksStatus;
    if (was !== 'error' || tracksStatus === 'error') return;
    requestAnimationFrame(() => {
      const a = document.activeElement;
      if (a && a !== document.body && rootRef.current?.contains(a)) return;
      tracksSwitchRef.current?.focus();
    });
  }, [tracksStatus]);
  useEffect(() => {
    const was = prevTerrainStatus.current;
    prevTerrainStatus.current = terrainStatus;
    if (was !== 'error' || terrainStatus === 'error') return;
    requestAnimationFrame(() => {
      const a = document.activeElement;
      if (a && a !== document.body && rootRef.current?.contains(a)) return;
      terrainSwitchRef.current?.focus();
    });
  }, [terrainStatus]);

  return (
    <section ref={rootRef} className="sheet sheet--layers" aria-label="Map layers" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <div className="sheet__titles">
          <h2 className="t-title">Map layers</h2>
          <p className="t-caption">Tracks, contours and terrain from open data. Saved on this device for offline use. On phones all three start off to keep panning smooth; turn on what you need.</p>
        </div>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close map layers">
          <CloseIcon />
        </button>
      </div>
      <div className="sheet__body">
        <div className="toggle-row">
          <div className="toggle-row__text">
            <span className="toggle-row__label" id="layer-tracks-label">4WD tracks and grades</span>
            <span className="toggle-row__sub">
              Fire trails and unsealed roads coloured by grade 1–5, from zoom 10. Dashes mark 4WD-only
              tracks, amber dots seasonal closures, dashed grey closed tracks, and dots are gates.
            </span>
          </div>
          <button
            ref={tracksSwitchRef}
            className="toggle"
            type="button"
            role="switch"
            aria-checked={prefs.tracks4wd}
            aria-labelledby="layer-tracks-label"
            onClick={() => onChange({ ...prefs, tracks4wd: !prefs.tracks4wd })}
          />
        </div>
        {tracksNote && (
          <p className="t-caption layers-status" role="status">
            {tracksNote}
            {tracksStatus === 'error' && onRetryTracks && (
              <button className="btn btn--ghost btn--sm" type="button" onClick={onRetryTracks}>Try again</button>
            )}
          </p>
        )}

        <div className="toggle-row">
          <div className="toggle-row__text">
            <span className="toggle-row__label" id="layer-contours-label">Contour lines</span>
            <span className="toggle-row__sub">A line every 100 m; thicker index lines every 500 m.</span>
          </div>
          <button
            className="toggle"
            type="button"
            role="switch"
            aria-checked={prefs.contours}
            aria-labelledby="layer-contours-label"
            onClick={() => onChange({ ...prefs, contours: !prefs.contours })}
          />
        </div>

        <div className="toggle-row">
          <div className="toggle-row__text">
            <span className="toggle-row__label" id="layer-hillshade-label">Terrain shading</span>
            <span className="toggle-row__sub">Shaded relief from a 250 m elevation grid, lit from the north-west.</span>
          </div>
          <button
            ref={terrainSwitchRef}
            className="toggle"
            type="button"
            role="switch"
            aria-checked={prefs.hillshade}
            aria-labelledby="layer-hillshade-label"
            onClick={() => onChange({ ...prefs, hillshade: !prefs.hillshade })}
          />
        </div>
        {terrainNote && (
          <p className="t-caption layers-status" role="status">
            {terrainNote}
            {terrainStatus === 'error' && onRetryTerrain && (
              <button className="btn btn--ghost btn--sm" type="button" onClick={onRetryTerrain}>Try again</button>
            )}
          </p>
        )}

        <div className="fuel-block">
          <span className="t-micro faint">4WD track grade</span>
          <ul className="layers-legend" aria-label="Track colour legend">
            {[1, 2, 3, 4, 5, 0].map((g) => (
              <li key={g}>
                <span className="layers-swatch" style={{ borderTopColor: GRADE_COLOUR[g] }} aria-hidden="true" />
                <span>{TRACK_GRADE_LABEL[g]}</span>
              </li>
            ))}
            <li>
              <span className="layers-swatch layers-swatch--dash" style={{ borderTopColor: '#3A2E22' }} aria-hidden="true" />
              <span>4WD only (dashed overlay)</span>
            </li>
            <li>
              <span className="layers-swatch layers-swatch--dot" style={{ borderTopColor: '#D98E00' }} aria-hidden="true" />
              <span>Seasonal closure</span>
            </li>
            <li>
              <span className="layers-swatch layers-swatch--dash" style={{ borderTopColor: '#8C8C8C' }} aria-hidden="true" />
              <span>Closed to public vehicles</span>
            </li>
            <li>
              <span className="layers-swatch layers-swatch--gate" aria-hidden="true" />
              <span>Gate: red locked or private, amber seasonal, pale other</span>
            </li>
          </ul>
          <p className="t-caption">
            {elevationAtCentre != null
              ? `Elevation at the map centre: ${elevationAtCentre} m.`
              : 'Elevation at the map centre: not available here.'}
          </p>
        </div>

        <p className="sheet__source">
          Tracks: © OpenStreetMap contributors (ODbL). Terrain: Mapzen terrain tiles (SRTM, ASTER GDEM,
          GMTED2010 and other open sources), Amazon Open Data. Grades are a guide only: check closures,
          gates and conditions with the land manager before you drive a remote track.
        </p>
      </div>
    </section>
  );
}
