import { useEffect, useMemo, useRef, useState } from 'react';
import { useMap, type RoadFeature } from '../map/useMap';
import { loadFixture, rankStreets, toStreets, type Street } from '../data/streets';
import {
  AlertIcon, HazardIcon, HomeIcon, LocateIcon, MicIcon, PlusIcon, SearchIcon, WorkIcon,
} from '../components/icons';
import { SearchResults } from './SearchResults';

export type ScreenState = 'ready' | 'denied' | 'empty' | 'offline' | 'loading';

const ORIGIN: [number, number] = [144.969, -37.8165]; // lng, lat — Melbourne CBD

export function MapScreen({ state }: { state: ScreenState }) {
  const mapEl = useRef<HTMLDivElement>(null);
  const [features, setFeatures] = useState<RoadFeature[]>([]);
  const { labels, loaded, panned, recentre } = useMap(mapEl, features);
  const [query, setQuery] = useState('');
  const [streets, setStreets] = useState<Street[]>([]);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    loadFixture()
      .then((f) => { setFeatures(f.features); setStreets(toStreets(f)); })
      .catch(() => setStreets([]));
  }, []);

  const results = useMemo(() => rankStreets(streets, query, ORIGIN), [streets, query]);
  const searching = focused && query.trim().length >= 2;

  return (
    <main className="screen">
      <div ref={mapEl} className="map" />

      {(state === 'ready' || state === 'empty' || state === 'offline') && loaded && (
        <div className="me" aria-label="Your position, approximate">
          <span className="me__halo" />
          <span className="me__dot" />
        </div>
      )}

      <div className="street-labels" aria-hidden="true">
        {labels.map((l) => (
          <span key={l.id} className="street-label" style={{ left: l.x, top: l.y, transform: `translate(-50%,-50%) rotate(${l.angle}deg)` }}>
            {l.name}
          </span>
        ))}
      </div>

      <header className="top">
        <div className={`searchbar ${searching ? 'searchbar--active' : ''}`}>
          <SearchIcon className="searchbar__icon" />
          <input
            className="searchbar__input"
            type="search"
            inputMode="search"
            placeholder="Where to?"
            aria-label="Search for a destination"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); setFocused(false); (e.target as HTMLInputElement).blur(); } }}
          />
          <button className="searchbar__mic" type="button" aria-label="Search by voice">
            <MicIcon />
          </button>
        </div>

        {!searching && (
          <div className="chips-wrap">
          <div className="chips" role="list">
            {state === 'empty' ? (
              <>
                <button className="chip chip--ghost" role="listitem" type="button">
                  <PlusIcon /> Add Home
                </button>
                <button className="chip chip--ghost" role="listitem" type="button">
                  <PlusIcon /> Add Work
                </button>
              </>
            ) : (
              <>
                {/* No ETA here until routing lands: an invented travel time on a saved-place
                    chip is the kind of filler the design rules ban. */}
                <button className="chip" role="listitem" type="button"><HomeIcon /> Home</button>
                <button className="chip" role="listitem" type="button"><WorkIcon /> Work</button>
                <button className="chip chip--icon" role="listitem" type="button" aria-label="Save a place"><PlusIcon /></button>
              </>
            )}
          </div>
          {state === 'empty' && (
            <p className="chips-hint">
              No saved places yet. Save Home and Work once and they appear here, on every route.
            </p>
          )}
          </div>
        )}

        {state === 'denied' && (
          <div className="notice" role="status">
            <AlertIcon className="notice__icon" />
            <div>
              <b>Location is off</b>
              <p>Michi needs your location while a trip is active. Turn it on in Android settings.</p>
            </div>
            <button className="btn btn--secondary btn--sm" type="button">Open settings</button>
          </div>
        )}

        {state === 'offline' && (
          <div className="notice notice--warn" role="status">
            <HazardIcon className="notice__icon" />
            <div>
              <b>Offline</b>
              <p>Showing the last downloaded map. Live traffic and reports are unavailable.</p>
            </div>
          </div>
        )}

        {state === 'loading' && (
          <div className="notice notice--quiet" role="status">
            <span className="spinner" aria-hidden="true" />
            <div><b>Locating you</b><p>Search works now; the map is still loading.</p></div>
          </div>
        )}
      </header>

      {searching && (
        <SearchResults query={query} results={results} onClose={() => { setFocused(false); setQuery(''); }} />
      )}

      <div className={`bottom ${searching ? 'bottom--hidden' : ''}`}>
        <span className="attrib">© OpenStreetMap contributors</span>
        <div className="bottom__actions">
          {panned && (
            <button className="fab fab--small" type="button" onClick={recentre} aria-label="Recentre the map">
              <LocateIcon />
            </button>
          )}
          <button className="fab" type="button">
            <HazardIcon />
            Report
          </button>
        </div>
      </div>
    </main>
  );
}
