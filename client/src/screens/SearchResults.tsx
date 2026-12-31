import { useEffect, useRef } from 'react';
import { formatDistance } from '../data/geo';
import { CLASS_LABEL, TRAIL_KIND_LABEL, isDestinationSearch, placeKindLabel, type Destination } from '../data/streets';
import { LocateIcon, PinIcon } from '../components/icons';
import { activeRegion, placeStateLabel } from '../data/region';

type Props = {
  query: string;
  results: Destination[];
  /** Short message when the picked place is already on the drive. */
  notice?: string | null;
  /** True when the shop list hit its cap and some matches are not shown. */
  capped?: boolean;
  onPick: (destination: Destination) => void;
  /** Shown while the search box is asking for the route start and the device position is known. */
  onUseMyLocation?: (() => void) | null;
  onClose: () => void;
};

function subtitle(d: Destination): string {
  if (d.kind === 'trail') return `${TRAIL_KIND_LABEL[d.klass] ?? 'Trail'} · ${placeStateLabel(d.lng, d.lat)}`;
  if (d.kind === 'town') return `${placeKindLabel(d.klass)} · ${placeStateLabel(d.lng, d.lat)}`;
  if (d.kind === 'address') return `Address · ${d.klass}`;
  if (d.kind === 'poi') return d.klass;
  if (d.kind === 'pin') return d.klass;
  return `${CLASS_LABEL[d.klass] ?? 'Road'} · Melbourne`;
}

export function SearchResults({ query, results, notice, capped = false, onPick, onUseMyLocation = null, onClose }: Props) {
  const empty = results.length === 0;
  // Two typed characters that fold to fewer than two letters, like "!!" or "a-", are
  // not a search yet: say to keep typing instead of "Nothing called …".
  const tooShort = !isDestinationSearch(query);
  // A changed search starts at the top of its list, not at the scroll position of the old one.
  const listRef = useRef<HTMLUListElement>(null);
  const trimmed = query.trim();
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [trimmed]);

  return (
    <section
      className="results"
      aria-label="Search results"
      onKeyDown={(e) => {
        // Escape closes the search from anywhere in the list, not only in the search box.
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="results__head">
        <span className="t-micro faint">
          {tooShort ? 'Type two letters' : empty ? 'No match' : `${results.length} ${results.length === 1 ? 'result' : 'results'}`}
        </span>
        {/* The sheet covers the map's attribution corner, so the credit moves here
            rather than being hidden behind the list. */}
        <span className="attrib attrib--inline">© OpenStreetMap contributors</span>
        <button className="results__close" type="button" onClick={onClose}>Cancel</button>
      </div>

      {notice && <p className="info-line info-line--warn results__notice" role="status">{notice}</p>}

      {onUseMyLocation && (
        <div className="results__start">
          <button className="btn btn--secondary btn--sm" type="button" onClick={onUseMyLocation}>
            <LocateIcon size={18} /> Use my location
          </button>
        </div>
      )}

      {empty ? (
        <div className="results__empty">
          <h2 className="t-body">
            {tooShort ? 'Keep typing' : `Nothing called “${query}” in this map`}
          </h2>
          <p className="t-caption">
            {tooShort
              ? 'Search needs at least two letters.'
              : activeRegion.searchHint}
          </p>
        </div>
      ) : (
        <>
        <ul className="results__list" ref={listRef}>
          {results.map((r) => (
            <li key={r.id}>
              <button className="result" type="button" onClick={() => onPick(r)}>
                <span className="result__icon"><PinIcon /></span>
                <span className="result__main">
                  <span className="result__name">{r.name}</span>
                  <span className="result__sub">{subtitle(r)}</span>
                </span>
                <span className="result__dist">{formatDistance(r.distance ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
        {capped && (
          <p className="t-caption results__more">
            Showing the {results.length} closest matches. Type more of the name to narrow the list.
          </p>
        )}
        </>
      )}
    </section>
  );
}
