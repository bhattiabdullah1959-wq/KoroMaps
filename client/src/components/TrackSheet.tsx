import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Tracker } from '../useTrackRecording';
import { formatDistance, formatDuration } from '../data/geo';
import { trackStats } from '../data/tracker';
import { CloseIcon } from './icons';

type Props = {
  tracker: Tracker;
  /** Saved track shown on the map, if any. */
  viewingId: string | null;
  onView: (id: string | null) => void;
  onClose: () => void;
};

function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function dateText(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-AU', {
      timeZone: 'Australia/Melbourne', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

/**
 * GPS track recorder panel: start / pause / resume / finish, live stats, the saved
 * tracks list with GPX export, rename, delete and "show on map".
 */
export function TrackSheet({ tracker, viewingId, onView, onClose }: Props) {
  const { state, stats } = tracker;
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const recording = state.active != null;
  const gpsLabel = state.geo === 'on' ? 'GPS fix' : state.geo === 'requesting' ? 'Waiting for GPS…'
    : state.geo === 'denied' ? 'Location off' : state.geo === 'unavailable' ? 'No GPS' : state.geo === 'error' ? 'No fix yet' : 'Paused';

  const exportTrack = (id: string) => {
    const track = state.tracks.find((t) => t.id === id);
    if (!track) return;
    const name = tracker.exportTrack(track);
    setNotice(`Saved ${name} to your downloads. Open it in any app that reads GPX.`);
  };

  const finish = () => {
    const done = tracker.finish();
    if (done) {
      setNotice(`Saved "${done.name}".`);
      onView(null);
    }
  };

  const remove = (id: string, name: string) => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete "${name}"? This cannot be undone.`)) return;
    tracker.removeTrack(id);
    if (viewingId === id) onView(null);
    setNotice(`Deleted "${name}".`);
  };

  return (
    <section className="sheet sheet--tracks" aria-label="Tracks and GPS recording" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <div className="sheet__titles">
          <h2 className="t-title">Tracks &amp; GPS</h2>
          <p className="t-caption">Record where you go, save it on this device, and export GPX.</p>
        </div>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close tracks">
          <CloseIcon />
        </button>
      </div>
      <div className="sheet__body">
        {notice && <p className="invite-note" role="status">{notice}</p>}
        {state.message && <p className="fuel-warn" role="status">{state.message}</p>}

        {!recording ? (
          <>
            <button
              className="btn btn--primary btn--large"
              type="button"
              onClick={() => { setNotice(null); tracker.start(); }}
            >
              ● Start recording
            </button>
            <p className="t-caption">
              The map draws your line as you walk, ride or drive. Keep this tab open while it records;
              where the browser allows it, the screen stays awake. For a long hike or a 4WD trip with
              the screen locked, use the Koro Maps iPhone app: it records in the background and exports
              the same GPX files.
            </p>
          </>
        ) : (
          <>
            <dl className="fuel-stats track-stats">
              <div><dt>Time</dt><dd>{clockText(stats?.durationS ?? 0)}</dd></div>
              <div><dt>Distance</dt><dd>{formatDistance(stats?.distanceM ?? 0)}</dd></div>
              <div><dt>Climb</dt><dd>{stats ? `${stats.gainM} m` : '—'}</dd></div>
              <div><dt>Elevation</dt><dd>{stats?.lastEle != null ? `${stats.lastEle} m` : '—'}</dd></div>
              <div><dt>Points</dt><dd>{stats?.points ?? 0}</dd></div>
              <div><dt>{state.paused ? 'Paused' : gpsLabel}</dt><dd>{stats?.maxEle != null ? `${stats.maxEle} m high` : '—'}</dd></div>
            </dl>
            <div className="track-actions">
              {state.paused ? (
                <button className="btn btn--secondary" type="button" onClick={tracker.resume}>Resume</button>
              ) : (
                <button className="btn btn--secondary" type="button" onClick={tracker.pause}>Pause</button>
              )}
              <button className="btn btn--primary" type="button" onClick={finish} disabled={(stats?.points ?? 0) < 2}>Finish</button>
            </div>
            <button
              className="btn btn--ghost btn--sm"
              type="button"
              onClick={() => {
                if (typeof window === 'undefined' || window.confirm('Discard this recording? It will not be saved.')) {
                  tracker.discard();
                  setNotice('Recording discarded.');
                }
              }}
            >
              Discard recording
            </button>
          </>
        )}

        <hr className="rule" />

        <span className="t-micro faint">Saved tracks ({state.tracks.length})</span>
        {state.tracks.length === 0 ? (
          <p className="t-caption">
            No saved tracks yet. Tap Start recording, walk or drive, then tap Finish. Export GPX to open
            the track in any mapping app.
          </p>
        ) : (
          <ul className="track-list">
            {state.tracks.map((t) => {
              const st = trackStats(t);
              const meta = [dateText(t.startedAt), formatDistance(st.distanceM), formatDuration(st.durationS), `${st.gainM} m climb`];
              if (t.endedAt == null) meta.push('not finished');
              return (
                <li key={t.id} className="track-item">
                  {editingId === t.id ? (
                    <>
                      <label className="t-caption" htmlFor={`rename-${t.id}`}>Track name</label>
                      <input
                        id={`rename-${t.id}`}
                        className="field__input"
                        value={editName}
                        maxLength={80}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                      <div className="track-actions">
                        <button
                          className="btn btn--primary btn--sm"
                          type="button"
                          onClick={() => { tracker.renameTrack(t.id, editName); setEditingId(null); }}
                        >
                          Save name
                        </button>
                        <button className="btn btn--ghost btn--sm" type="button" onClick={() => setEditingId(null)}>Cancel</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="track-item__name">{t.name}</span>
                      <span className="track-item__meta">{meta.join(' · ')}</span>
                      <div className="track-actions">
                        <button
                          className={`btn btn--sm ${viewingId === t.id ? 'btn--primary' : 'btn--secondary'}`}
                          type="button"
                          onClick={() => onView(viewingId === t.id ? null : t.id)}
                        >
                          {viewingId === t.id ? 'Hide on map' : 'Show on map'}
                        </button>
                        <button className="btn btn--secondary btn--sm" type="button" onClick={() => exportTrack(t.id)}>Export GPX</button>
                        <button className="btn btn--ghost btn--sm" type="button" onClick={() => { setEditingId(t.id); setEditName(t.name); }}>Rename</button>
                        <button className="btn btn--ghost btn--sm" type="button" onClick={() => remove(t.id, t.name)}>Delete</button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className="sheet__source">
          GPX files follow the GPX 1.1 format (lat, lon, elevation when the phone reports it, time in UTC).
          A browser cannot keep GPS running when the phone screen sleeps or the tab closes.
        </p>
      </div>
    </section>
  );
}
