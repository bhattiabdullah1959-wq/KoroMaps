import { formatDistance, type Street } from '../data/streets';
import { PinIcon } from '../components/icons';

type Props = {
  query: string;
  results: Street[];
  onClose: () => void;
};

const CLASS_LABEL: Record<string, string> = {
  motorway: 'Freeway',
  primary: 'Main road',
  secondary: 'Road',
  tertiary: 'Road',
  local: 'Street',
};

export function SearchResults({ query, results, onClose }: Props) {
  const empty = results.length === 0;

  return (
    <section className="results" aria-label="Search results">
      <div className="results__head">
        <span className="t-micro faint">
          {empty ? 'No match' : `${results.length} ${results.length === 1 ? 'result' : 'results'}`}
        </span>
        {/* The sheet covers the map's attribution corner, so the credit moves here
            rather than being hidden behind the list. */}
        <span className="attrib attrib--inline">© OpenStreetMap contributors</span>
        <button className="results__close" type="button" onClick={onClose}>Cancel</button>
      </div>

      {empty ? (
        <div className="results__empty">
          <h2 className="t-body">Nothing called “{query}” in this map</h2>
          <p className="t-caption">
            The dev map covers the Melbourne CBD and St Kilda Rd only. Pan the map and try again,
            or search for a name you can see on screen.
          </p>
        </div>
      ) : (
        <ul className="results__list">
          {results.map((r) => (
            <li key={r.id}>
              <button className="result" type="button">
                <span className="result__icon"><PinIcon /></span>
                <span className="result__main">
                  <span className="result__name">{r.name}</span>
                  <span className="result__sub">
                    {CLASS_LABEL[r.klass] ?? 'Road'} · Melbourne
                  </span>
                </span>
                <span className="result__dist">{formatDistance(r.distance)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
