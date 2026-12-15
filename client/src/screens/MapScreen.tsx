import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NO_OVERLAY, showHighways, useMap, type MapOverlay, type RoadFeature } from '../map/useMap';
import {
  loadFixture, loadTowns, rankDestinations, toStreets,
  type Destination, type Street, type Town,
} from '../data/streets';
import { buildGraph, route as findRoute, type Graph, type RouteResult } from '../data/network';
import { planFuel, type FuelFile, type FuelPlan } from '../data/fuel';
import { buildInviteLink, readInviteFromHash } from '../data/invite';
import { loadGarage, saveGarage, type Garage } from '../data/garage';
import type { VehicleFile } from '../data/cars';
import { metresBetween } from '../data/geo';
import {
  AlertIcon, BrandMark, CarIcon, CloseIcon, DestPinIcon, HazardIcon, HomeIcon, LocateIcon, MicIcon, PlusIcon, WorkIcon,
} from '../components/icons';
import { SearchResults } from './SearchResults';
import { DriveSheet } from './DriveSheet';
import { FuelAlert } from './FuelAlert';
import { GarageSheet } from './GarageSheet';
import { InviteSheet } from './InviteSheet';

export type ScreenState = 'ready' | 'denied' | 'empty' | 'offline' | 'loading';

const ORIGIN: [number, number] = [144.969, -37.8165]; // lng, lat — Melbourne CBD
/** How much the "Prefer back roads" switch multiplies motorway time in the router. */
const FREEWAY_PENALTY = 4;
type Panel = 'none' | 'drive' | 'garage' | 'invite';

export function MapScreen({ state }: { state: ScreenState }) {
  const mapEl = useRef<HTMLDivElement>(null);
  const [features, setFeatures] = useState<RoadFeature[]>([]);
  const [streets, setStreets] = useState<Street[]>([]);
  const [towns, setTowns] = useState<Town[]>([]);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);

  const [destination, setDestination] = useState<Destination | null>(null);
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [avoidBack, setAvoidBack] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [panel, setPanel] = useState<Panel>('none');
  const [invited, setInvited] = useState(false);
  const [stopsAccepted, setStopsAccepted] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [sheetH, setSheetH] = useState(0);
  const driveSheetRef = useRef<HTMLElement | null>(null);

  const [garage, setGarage] = useState<Garage>(() => loadGarage());
  const [vehicles, setVehicles] = useState<VehicleFile | null>(null);
  const [vehiclesFailed, setVehiclesFailed] = useState(false);
  const [fuelFile, setFuelFile] = useState<FuelFile | null>(null);
  const [fuelFailed, setFuelFailed] = useState(false);
  const [highways, setHighways] = useState<RoadFeature[] | null>(null);

  // Offline means: the saved copy only. Drives, garage and fuel stops work; group
  // drives and reports need the internet.
  const offline = state === 'offline';

  const cbdGraphRef = useRef<Graph | null>(null);
  const fullGraphRef = useRef<Graph | null>(null);
  const highwayFeaturesRef = useRef<RoadFeature[] | null>(null);
  const highwayPromiseRef = useRef<Promise<RoadFeature[]> | null>(null);
  const fuelPromiseRef = useRef<Promise<FuelFile> | null>(null);
  const fuelRef = useRef<FuelFile | null>(null);
  const vehiclesPromiseRef = useRef<Promise<VehicleFile> | null>(null);
  const alertedKeyRef = useRef<string | null>(null);

  // Base data: the CBD road fixture and the Victorian town list.
  useEffect(() => {
    loadFixture()
      .then((f) => { setFeatures(f.features); setStreets(toStreets(f)); })
      .catch(() => setStreets([]));
    loadTowns().then(setTowns).catch(() => setTowns([]));
  }, []);

  // ---- graph + routing -------------------------------------------------

  const ensureCbdGraph = useCallback(async (): Promise<Graph> => {
    if (cbdGraphRef.current) return cbdGraphRef.current;
    const f = await loadFixture();
    const graph = buildGraph(f.features);
    cbdGraphRef.current = graph;
    return graph;
  }, []);

  const ensureHighways = useCallback(async (): Promise<RoadFeature[]> => {
    if (highwayFeaturesRef.current) return highwayFeaturesRef.current;
    if (!highwayPromiseRef.current) {
      highwayPromiseRef.current = fetch('/fixtures/victoria-highways.geojson')
        .then(async (r) => {
          if (!r.ok) throw new Error(`highways ${r.status}`);
          const json = await r.json();
          const roads = json.features as RoadFeature[];
          highwayFeaturesRef.current = roads;
          return roads;
        })
        .catch((err) => { highwayPromiseRef.current = null; throw err; });
    }
    return highwayPromiseRef.current;
  }, []);

  const ensureFullGraph = useCallback(async (): Promise<Graph> => {
    if (fullGraphRef.current) return fullGraphRef.current;
    const [f, hw] = await Promise.all([loadFixture(), ensureHighways()]);
    const graph = buildGraph([...f.features, ...hw]);
    fullGraphRef.current = graph;
    setHighways(hw);
    return graph;
  }, [ensureHighways]);

  const plan = useCallback(async (dest: Destination, avoid: boolean) => {
    setPlanning(true);
    setRouteError(null);
    try {
      const graph = dest.kind === 'town' ? await ensureFullGraph() : await ensureCbdGraph();
      const result = findRoute(graph, ORIGIN, [dest.lng, dest.lat], {
        freewayPenalty: avoid ? FREEWAY_PENALTY : 1,
      });
      if (!result) {
        setRouteResult(null);
        setRouteError(
          dest.kind === 'town'
            ? `No driving route to ${dest.name} on this map. The dev road network has Melbourne's city streets and Victoria's motorways and major highways only.`
            : `No driving route to ${dest.name} on this map.`,
        );
      } else {
        setRouteResult(result);
      }
    } catch {
      setRouteResult(null);
      setRouteError('The road data could not load. Check your connection and try again.');
    } finally {
      setPlanning(false);
    }
  }, [ensureCbdGraph, ensureFullGraph]);

  const chooseDestination = useCallback((dest: Destination, byInvite = false, avoid = avoidBack) => {
    setFocused(false);
    setQuery('');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setDestination(dest);
    setInvited(byInvite);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    setRouteResult(null);
    setPanel('drive');
    void plan(dest, avoid);
  }, [plan, avoidBack]);

  const toggleBackRoads = useCallback(() => {
    if (!destination) return;
    const next = !avoidBack;
    setAvoidBack(next);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    void plan(destination, next);
  }, [avoidBack, destination, plan]);

  const closePlan = useCallback(() => {
    // Drop the invite payload from the address bar so a reload starts fresh.
    if (window.location.hash.startsWith('#drive=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    setPanel('none');
    setDestination(null);
    setRouteResult(null);
    setRouteError(null);
    setPlanning(false);
    setStopsAccepted(false);
    setAlertOpen(false);
    setInvited(false);
    alertedKeyRef.current = null;
  }, []);

  // An invite link opens the same drive for whoever has the link. It also applies
  // when the link is pasted into a tab that already has Michi open.
  useEffect(() => {
    const applyInvite = () => {
      const invite = readInviteFromHash(window.location.hash);
      if (!invite) return;
      const dest: Destination = {
        id: `invite-${invite.lng},${invite.lat}`,
        name: invite.name,
        kind: invite.kind,
        lng: invite.lng,
        lat: invite.lat,
        klass: invite.klass ?? (invite.kind === 'town' ? 'town' : 'local'),
        distance: metresBetween(ORIGIN, [invite.lng, invite.lat]),
      };
      setAvoidBack(invite.avoidFreeways);
      setInvited(true);
      setDestination(dest);
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
      setPanel('drive');
      void plan(dest, invite.avoidFreeways);
    };
    applyInvite();
    window.addEventListener('hashchange', applyInvite);
    return () => window.removeEventListener('hashchange', applyInvite);
  }, [plan]);

  // An invite sheet cannot be used without the internet; fall back to the drive.
  useEffect(() => {
    if (offline && panel === 'invite') setPanel('drive');
  }, [offline, panel]);

  // ---- fuel prices and car catalogue, loaded on first use ---------------

  const ensureFuel = useCallback(async (): Promise<FuelFile> => {
    if (fuelRef.current) return fuelRef.current;
    if (!fuelPromiseRef.current) {
      fuelPromiseRef.current = fetch('/fixtures/fuel-prices.json')
        .then(async (r) => {
          if (!r.ok) throw new Error(`fuel prices ${r.status}`);
          const data = (await r.json()) as FuelFile;
          fuelRef.current = data;
          return data;
        })
        .catch((err) => { fuelPromiseRef.current = null; throw err; });
    }
    return fuelPromiseRef.current;
  }, []);

  useEffect(() => {
    if (!routeResult || fuelRef.current) return;
    let alive = true;
    ensureFuel()
      .then((data) => { if (alive) { setFuelFile(data); setFuelFailed(false); } })
      .catch(() => { if (alive) setFuelFailed(true); });
    return () => { alive = false; };
  }, [routeResult, ensureFuel]);

  useEffect(() => {
    if (panel !== 'garage' || vehicles || vehiclesFailed) return;
    let alive = true;
    if (!vehiclesPromiseRef.current) {
      vehiclesPromiseRef.current = fetch('/fixtures/vehicles.json')
        .then(async (r) => {
          if (!r.ok) throw new Error(`vehicles ${r.status}`);
          return (await r.json()) as VehicleFile;
        })
        .catch((err) => { vehiclesPromiseRef.current = null; throw err; });
    }
    vehiclesPromiseRef.current
      .then((data) => { if (alive) setVehicles(data); })
      .catch(() => { if (alive) setVehiclesFailed(true); });
    return () => { alive = false; };
  }, [panel, vehicles, vehiclesFailed]);

  // ---- cars, fuel plan, the popup ---------------------------------------

  const activeCar = useMemo(
    () => garage.cars.find((c) => c.id === garage.activeId) ?? null,
    [garage],
  );

  const updateGarage = useCallback((next: Garage) => {
    setGarage(next);
    saveGarage(next);
  }, []);

  const fuelPlan = useMemo<FuelPlan | null>(() => {
    if (!routeResult || !activeCar || !fuelFile) return null;
    return planFuel(routeResult, activeCar, fuelFile.stations, fuelFile.fuelTypes);
  }, [routeResult, activeCar, fuelFile]);

  // The popup appears whenever one tank cannot cover the drive: with stops to offer,
  // or with the reason no stop could be planned.
  const alertKey = destination && routeResult && activeCar && fuelPlan && fuelPlan.needsStop
    && (fuelPlan.stops.length > 0 || fuelPlan.failure)
    ? `${destination.id}|${destination.lng},${destination.lat}|${avoidBack ? 'b' : 'f'}|${activeCar.id}|${activeCar.tankL}`
    : null;

  useEffect(() => {
    if (!alertKey) {
      setAlertOpen(false);
      return;
    }
    if (alertedKeyRef.current === alertKey) return;
    alertedKeyRef.current = alertKey;
    setAlertOpen(true);
  }, [alertKey]);

  const showStopsOnMap = Boolean(stopsAccepted && fuelPlan && !fuelPlan.failure && fuelPlan.stops.length > 0);

  const overlay = useMemo<MapOverlay>(() => {
    if (!routeResult && !destination) return NO_OVERLAY;
    return {
      route: routeResult ? routeResult.coordinates : null,
      destination: destination ? [destination.lng, destination.lat] : null,
      stops: showStopsOnMap && fuelPlan
        ? fuelPlan.stops.map((s, i) => ({ id: `stop-${i}-${s.station.id}`, lng: s.station.lng, lat: s.station.lat }))
        : [],
      bottomPad: sheetH,
    };
  }, [routeResult, destination, showStopsOnMap, fuelPlan, sheetH]);

  // Fit the route into the part of the map the drive sheet leaves uncovered.
  useEffect(() => {
    const el = driveSheetRef.current;
    if (panel !== 'drive' || !routeResult || !el) return;
    const measure = () => setSheetH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [panel, routeResult, destination]);

  const { labels, stops: stopLabels, me, destPin, loaded, panned, recentre, mapRef } = useMap(mapEl, features, overlay);

  // Long-distance roads appear on the map the first time a drive leaves the CBD.
  useEffect(() => {
    if (!highways || !loaded || !mapRef.current) return;
    showHighways(mapRef.current, highways);
  }, [highways, loaded, mapRef]);

  // ---- search ------------------------------------------------------------

  const results = useMemo(() => rankDestinations(streets, towns, query, ORIGIN), [streets, towns, query]);
  const searching = focused && query.trim().length >= 2;

  const openGarage = useCallback(() => {
    if (vehiclesFailed) setVehiclesFailed(false);
    setPanel('garage');
  }, [vehiclesFailed]);

  const leaveGarage = useCallback(() => {
    setPanel(destination ? 'drive' : 'none');
  }, [destination]);

  const inviteLink = destination
    ? buildInviteLink(`${window.location.origin}${window.location.pathname}`, {
        name: destination.name,
        kind: destination.kind,
        lng: destination.lng,
        lat: destination.lat,
        avoidFreeways: avoidBack,
        klass: destination.klass,
      })
    : '';

  const priceNote = fuelFile
    ? `Fuel prices: ${fuelFile.attribution}. Updated ${fuelFile.prices_updated}; about 24 hours behind the pump.${offline ? ' From the copy saved on this device.' : ''}`
    : null;

  const sheetOpen = panel !== 'none';

  return (
    <main className="screen">
      <div ref={mapEl} className="map" />

      {(state === 'ready' || state === 'empty' || state === 'offline') && loaded && me && (
        <div className="me" style={{ left: me.x, top: me.y }} aria-label="Your position, approximate">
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

      <div className="stop-labels" aria-hidden="true">
        {stopLabels.map((s) => (
          <span key={s.id} className="stop-marker" style={{ left: s.x, top: s.y }}>{s.index}</span>
        ))}
      </div>

      {destPin && (
        <div className="dest-pin" style={{ left: destPin.x, top: destPin.y }} aria-hidden="true">
          <DestPinIcon size={38} />
        </div>
      )}

      <header className="top">
        <div className={`searchbar ${searching ? 'searchbar--active' : ''}`}>
          <BrandMark size={30} className="searchbar__brand" />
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

        {!searching && !sheetOpen && (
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

        {/* While a sheet is open the sheet itself carries the offline note, so the
            notice does not sit over the destination pin and the chosen route. */}
        {offline && !sheetOpen && (
          <div className="notice notice--warn" role="status">
            <HazardIcon className="notice__icon" />
            <div>
              <b>Offline</b>
              <p>Using the map saved on this device. Drives and speed limits work. Group drives and reports need the internet.</p>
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
        <SearchResults
          query={query}
          results={results}
          onPick={(d) => chooseDestination(d)}
          onClose={() => { setFocused(false); setQuery(''); }}
        />
      )}

      {panel === 'drive' && destination && routeResult && (
        <DriveSheet
          destination={destination}
          route={routeResult}
          avoidBack={avoidBack}
          onToggleBack={toggleBackRoads}
          car={activeCar}
          fuelPlan={fuelPlan}
          fuelFailed={fuelFailed}
          priceNote={priceNote}
          invited={invited}
          offline={offline}
          stopsAccepted={stopsAccepted}
          rootRef={driveSheetRef}
          onOpenGarage={openGarage}
          onInvite={() => { if (!offline) setPanel('invite'); }}
          onShowStops={() => { setAlertOpen(false); setStopsAccepted(true); }}
          onClose={closePlan}
        />
      )}

      {panel === 'drive' && destination && !routeResult && (
        <section className="sheet sheet--drive" aria-label="Drive plan">
          <div className="sheet__head">
            <div className="sheet__titles">
              <h2 className="t-title">{destination.name}</h2>
              <p className="t-caption">Drive plan</p>
            </div>
            <button className="sheet__close" type="button" onClick={closePlan} aria-label="Close drive plan">
              <CloseIcon />
            </button>
          </div>
          <div className="sheet__body">
            {routeError ? (
              <div className="fuel-warn" role="status">
                <AlertIcon className="fuel-warn__icon" />
                <div>
                  <b>No route on this map</b>
                  <p>{routeError}</p>
                </div>
              </div>
            ) : (
              <p className="t-caption garage-wait" role="status">
                <span className="spinner" aria-hidden="true" /> {planning ? 'Working out the route…' : 'Loading the road data…'}
              </p>
            )}
          </div>
        </section>
      )}

      {panel === 'garage' && (
        <GarageSheet
          garage={garage}
          vehicles={vehicles}
          vehiclesFailed={vehiclesFailed}
          onChange={updateGarage}
          onClose={leaveGarage}
        />
      )}

      {panel === 'invite' && !offline && destination && routeResult && (
        <InviteSheet
          link={inviteLink}
          destinationName={destination.name}
          distanceM={routeResult.distanceM}
          onClose={() => setPanel('drive')}
        />
      )}

      {alertOpen && activeCar && fuelPlan && destination && routeResult && (
        <FuelAlert
          destinationName={destination.name}
          distanceM={routeResult.distanceM}
          car={activeCar}
          plan={fuelPlan}
          onAccept={() => { setAlertOpen(false); setStopsAccepted(true); setPanel('drive'); }}
          onDismiss={() => setAlertOpen(false)}
        />
      )}

      <div className={`bottom ${searching || sheetOpen ? 'bottom--hidden' : ''}`}>
        <span className="attrib">© OpenStreetMap contributors</span>
        <div className="bottom__actions">
          {panned && (
            <button className="fab fab--small fab--locate" type="button" onClick={recentre} aria-label="Recentre the map">
              <LocateIcon />
            </button>
          )}
          <button className="fab fab--small" type="button" onClick={openGarage} aria-label="Garage">
            <CarIcon />
          </button>
          {!offline && (
            <button className="fab fab--report" type="button">
              <HazardIcon />
              Report
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
