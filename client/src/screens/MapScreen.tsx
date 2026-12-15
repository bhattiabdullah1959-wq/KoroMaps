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
import { formatDistance, metresBetween, type LngLat } from '../data/geo';
import {
  STOP_TYPES, alongRoute, avatarIndex, cleanName, getClientId, initials, loadName, makeRoomId,
  rememberedName, saveName, stopLabel, type Role, type StopRequest, type StopType,
} from '../data/group';
import { activityProfile, type Activity } from '../data/activity';
import {
  applyTheme, loadThemePref, resolveTheme, saveThemePref, systemPrefersDark, type ThemePref,
} from '../data/theme';
import {
  AUTH_ERRORS, fetchAuthConfig, fetchMe, renameAccount, takeAuthReturn, type AccountUser, type AuthConfig,
} from '../data/account';
import { useGroup } from '../useGroup';
import {
  AlertIcon, BrandMark, CarIcon, CloseIcon, DestPinIcon, HazardIcon, HomeIcon, LocateIcon, MoonIcon,
  PersonIcon, PlusIcon, StopGlyph, SunIcon, WorkIcon,
} from '../components/icons';
import { SearchResults } from './SearchResults';
import { DriveSheet } from './DriveSheet';
import { FuelAlert } from './FuelAlert';
import { GarageSheet } from './GarageSheet';
import { InviteSheet } from './InviteSheet';
import { GroupSheet } from './GroupSheet';
import { GroupAlert } from './GroupAlert';
import { AccountSheet } from './AccountSheet';

export type ScreenState = 'ready' | 'denied' | 'empty' | 'offline' | 'loading';

const ORIGIN: [number, number] = [144.969, -37.8165]; // lng, lat — Melbourne CBD
/** How much the "Prefer back roads" switch multiplies motorway time in the router. */
const FREEWAY_PENALTY = 4;
type Panel = 'none' | 'drive' | 'garage' | 'invite' | 'group' | 'account';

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

  // ---- activity, theme, account ------------------------------------------
  const [activity, setActivity] = useState<Activity>('car');
  const [themePref, setThemePref] = useState<ThemePref>(() => loadThemePref());
  const [systemDark, setSystemDark] = useState(() => systemPrefersDark());
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig>({ local: true, google: false, facebook: false });
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const accountRef = useRef<AccountUser | null>(null);
  accountRef.current = account;

  // ---- group drive state -------------------------------------------------
  const [clientId] = useState(() => getClientId());
  const [myName, setMyName] = useState(() => loadName() ?? 'Driver');
  const [groupRoom, setGroupRoom] = useState<string | null>(null);
  const [groupRole, setGroupRole] = useState<Role>('host');
  const [picking, setPicking] = useState(false);
  const [pickType, setPickType] = useState<StopType>('lookout');
  const [pickPoint, setPickPoint] = useState<LngLat | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [pickSending, setPickSending] = useState(false);
  const [groupAlert, setGroupAlert] = useState<{ kind: 'accepted' | 'declined'; request: StopRequest } | null>(null);
  const seenResultsRef = useRef<Set<string>>(new Set());
  const seededRoomRef = useRef<string | null>(null);

  // Offline means: the saved copy only. Drives, garage and fuel stops work; group
  // drives and reports need the internet.
  const offline = state === 'offline';

  const groupOn = !offline && !!groupRoom && !!destination && !!routeResult;
  const group = useGroup({
    room: groupRoom,
    clientId,
    name: myName,
    role: groupRole,
    enabled: groupOn,
    fallback: ORIGIN,
  });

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

  const plan = useCallback(async (dest: Destination, avoid: boolean, act: Activity) => {
    setPlanning(true);
    setRouteError(null);
    const profile = activityProfile(act);
    try {
      const graph = dest.kind === 'town' ? await ensureFullGraph() : await ensureCbdGraph();
      const result = findRoute(graph, ORIGIN, [dest.lng, dest.lat], {
        freewayPenalty: profile.id === 'car' && avoid ? FREEWAY_PENALTY : 1,
        noMotorways: !profile.allowMotorways,
        ...(profile.avgKph != null ? { fixedSpeedKph: profile.avgKph } : {}),
      });
      if (!result) {
        setRouteResult(null);
        setRouteError(
          profile.id === 'car'
            ? (dest.kind === 'town'
              ? `No driving route to ${dest.name} on this map. The dev road network has Melbourne's city streets and Victoria's motorways and major highways only.`
              : `No driving route to ${dest.name} on this map.`)
            : `No ${profile.label.toLowerCase()} route to ${dest.name} on this map. The saved roads that reach it include motorways, and this mode leaves motorways out. There are no separate paths or trails in the saved map yet.`,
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

  const leaveGroup = useCallback(() => {
    setGroupRoom(null);
    setPicking(false);
    setPickPoint(null);
    setPickError(null);
    setPickSending(false);
    setGroupAlert(null);
    seenResultsRef.current = new Set();
    seededRoomRef.current = null;
  }, []);

  const chooseDestination = useCallback((dest: Destination, byInvite = false, avoid = avoidBack, act = activity) => {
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
    void plan(dest, avoid, act);
  }, [plan, avoidBack, activity]);

  const toggleBackRoads = useCallback(() => {
    if (!destination || activity !== 'car') return;
    const next = !avoidBack;
    setAvoidBack(next);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    void plan(destination, next, activity);
  }, [activity, avoidBack, destination, plan]);

  /** Switching activity keeps the destination and recalculates the route, time and fuel rules. */
  const changeActivity = useCallback((next: Activity) => {
    if (next === activity) return;
    setActivity(next);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    if (destination) void plan(destination, avoidBack, next);
  }, [activity, avoidBack, destination, plan]);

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
    setActivity('car');
    alertedKeyRef.current = null;
    leaveGroup();
  }, [leaveGroup]);

  // An invite link opens the same drive for whoever has the link. It also applies
  // when the link is pasted into a tab that already has Michi open. A link with a
  // room code also joins the live group drive as a member.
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
      const invitedActivity = invite.activity ?? 'car';
      setAvoidBack(invite.avoidFreeways);
      setActivity(invitedActivity);
      setInvited(true);
      setDestination(dest);
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
      seenResultsRef.current = new Set();
      seededRoomRef.current = null;
      if (invite.room) {
        setGroupRole('member');
        setGroupRoom(invite.room);
        // Keep the name this browser had; the fallback is saved too so a reload keeps it.
        setMyName(accountRef.current?.name ?? rememberedName('Guest'));
      } else {
        setGroupRoom(null);
      }
      setPanel('drive');
      void plan(dest, invite.avoidFreeways, invitedActivity);
    };
    applyInvite();
    window.addEventListener('hashchange', applyInvite);
    return () => window.removeEventListener('hashchange', applyInvite);
  }, [plan]);

  // ---- account and theme ------------------------------------------------

  const applyAccount = useCallback((user: AccountUser | null) => {
    setAccount(user);
    if (user) {
      // A signed-in account carries its name into every group drive on this browser.
      setMyName(user.name);
      saveName(user.name);
    }
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const mapTheme = resolveTheme(themePref, systemDark);
  useEffect(() => { applyTheme(mapTheme); }, [mapTheme]);
  const changeThemePref = useCallback((pref: ThemePref) => { setThemePref(pref); saveThemePref(pref); }, []);
  const toggleTheme = useCallback(() => {
    changeThemePref(mapTheme === 'dark' ? 'light' : 'dark');
  }, [changeThemePref, mapTheme]);

  useEffect(() => {
    if (offline) return;
    let alive = true;
    fetchAuthConfig().then((c) => { if (alive) setAuthConfig(c); });
    fetchMe().then((u) => { if (alive && u) applyAccount(u); });
    return () => { alive = false; };
  }, [offline, applyAccount]);

  // Back from a Google/Facebook sign-in: the relay returns ?michi_auth=ok or an error code.
  useEffect(() => {
    const ret = takeAuthReturn(window.location.href);
    if (ret.result === null) return;
    setPanel('account');
    if (ret.result === 'ok') {
      void fetchMe().then((u) => {
        if (u) {
          applyAccount(u);
          setAccountNotice(`Signed in as ${u.name}.`);
        }
      });
    } else {
      setAccountNotice(AUTH_ERRORS[ret.error ?? ''] ?? AUTH_ERRORS.oauth_failed);
    }
  }, [applyAccount]);

  // Group drive features cannot be used without the internet; fall back to the drive.
  useEffect(() => {
    if (!offline) return;
    if (panel === 'invite' || panel === 'group') setPanel('drive');
    if (picking) {
      setPicking(false);
      setPickPoint(null);
      setPickError(null);
    }
  }, [offline, panel, picking]);

  // The requester gets a popup when the group settles their stop request.
  useEffect(() => {
    const snapshot = group.state;
    if (!snapshot) return;
    if (seededRoomRef.current !== snapshot.room) {
      // Requests that were already settled before this tab joined do not pop up.
      seededRoomRef.current = snapshot.room;
      for (const r of snapshot.requests) {
        if (r.status !== 'open') seenResultsRef.current.add(r.id);
      }
      return;
    }
    for (const r of snapshot.requests) {
      if (r.by !== clientId || r.status === 'open' || seenResultsRef.current.has(r.id)) continue;
      seenResultsRef.current.add(r.id);
      setGroupAlert({ kind: r.status, request: r });
    }
  }, [group.state, clientId]);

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
    if (!routeResult || !activeCar || !fuelFile || activity !== 'car') return null;
    return planFuel(routeResult, activeCar, fuelFile.stations, fuelFile.fuelTypes);
  }, [routeResult, activeCar, fuelFile, activity]);

  // The popup appears whenever one tank cannot cover the drive: with stops to offer,
  // or with the reason no stop could be planned.
  const alertKey = activity === 'car' && destination && routeResult && activeCar && fuelPlan && fuelPlan.needsStop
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

  // ---- group stops, friends, stop picker --------------------------------

  /** Accepted stop requests, each snapped to its point on the chosen route. */
  const groupStops = useMemo(() => {
    if (!routeResult) return [];
    return group.requests
      .filter((r) => r.status === 'accepted')
      .map((r) => {
        const snap = alongRoute(routeResult.coordinates, [r.lng, r.lat]);
        return {
          id: r.id,
          type: r.type,
          label: stopLabel(r.type),
          byName: r.byName,
          alongM: snap?.alongM ?? 0,
          lng: snap?.point[0] ?? r.lng,
          lat: snap?.point[1] ?? r.lat,
        };
      })
      .sort((a, b) => a.alongM - b.alongM);
  }, [group.requests, routeResult]);

  /** Friends with a live position; you are not drawn twice. */
  const friendPins = useMemo(
    () => group.members
      .filter((m) => m.id !== clientId && m.lng != null && m.lat != null)
      .map((m) => ({ id: m.id, name: m.name, lng: m.lng as number, lat: m.lat as number })),
    [group.members, clientId],
  );

  /** Where the new stop would land on the route while picking. */
  const pickSnap = useMemo(
    () => (picking && pickPoint && routeResult ? alongRoute(routeResult.coordinates, pickPoint) : null),
    [picking, pickPoint, routeResult],
  );

  const overlay = useMemo<MapOverlay>(() => {
    if (!routeResult && !destination) return NO_OVERLAY;
    return {
      route: routeResult ? routeResult.coordinates : null,
      destination: destination ? [destination.lng, destination.lat] : null,
      stops: showStopsOnMap && fuelPlan
        ? fuelPlan.stops.map((s, i) => ({ id: `stop-${i}-${s.station.id}`, lng: s.station.lng, lat: s.station.lat }))
        : [],
      bottomPad: picking ? 150 : sheetH,
      friends: friendPins,
      groupStops: groupStops.map((s) => ({ id: s.id, type: s.type, lng: s.lng, lat: s.lat })),
      draft: pickSnap ? pickSnap.point : null,
    };
  }, [routeResult, destination, showStopsOnMap, fuelPlan, sheetH, picking, friendPins, groupStops, pickSnap]);

  const onMapClick = useCallback((lngLat: LngLat) => {
    if (picking) setPickPoint(lngLat);
  }, [picking]);

  // Fit the route into the part of the map the drive sheet leaves uncovered.
  useEffect(() => {
    const el = driveSheetRef.current;
    if (panel !== 'drive' || picking || !routeResult || !el) return;
    const measure = () => setSheetH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [panel, picking, routeResult, destination]);

  const {
    labels, stops: stopLabels, friends: friendLabels, groupStops: groupStopPins, draftPin, me, destPin,
    loaded, panned, recentre, mapRef,
  } = useMap(mapEl, features, overlay, onMapClick, mapTheme);

  // Long-distance roads appear on the map the first time a drive leaves the CBD.
  useEffect(() => {
    if (!highways || !loaded || !mapRef.current) return;
    showHighways(mapRef.current, highways, mapTheme);
  }, [highways, loaded, mapRef, mapTheme]);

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

  // ---- group drive actions -----------------------------------------------

  const openInvite = useCallback(() => {
    if (offline) return;
    if (!groupRoom) {
      // The first share starts the live group drive: the room code goes into the link
      // and the host joins it straight away.
      setGroupRoom(makeRoomId());
      setGroupRole('host');
      // The host's name is saved on first use, so a reload or reopening the invite keeps it.
      setMyName(account?.name ?? rememberedName('Driver'));
    }
    setPanel('invite');
  }, [account, offline, groupRoom]);

  const renameMe = useCallback((next: string) => {
    const clean = cleanName(next);
    if (!clean) return;
    setMyName(clean);
    saveName(clean);
    if (accountRef.current) {
      void renameAccount(clean).then((res) => { if (res.ok) setAccount(res.data.user); });
    }
  }, []);

  const startPick = useCallback(() => {
    setPickType('lookout');
    setPickPoint(null);
    setPickError(null);
    setPicking(true);
    setPanel('drive'); // the picker replaces both the group sheet and the drive sheet
  }, []);

  const cancelPick = useCallback(() => {
    setPicking(false);
    setPickPoint(null);
    setPickError(null);
  }, []);

  const sendPick = useCallback(async () => {
    if (!pickSnap || pickSending) return;
    setPickSending(true);
    setPickError(null);
    const ok = await group.requestStop({ type: pickType, lng: pickSnap.point[0], lat: pickSnap.point[1] });
    setPickSending(false);
    if (!ok) {
      setPickError('The group relay could not take the request. Check the connection and try again.');
      return;
    }
    setPicking(false);
    setPickPoint(null);
    setPanel('group');
  }, [pickSnap, pickSending, pickType, group]);

  const inviteLink = destination
    ? buildInviteLink(`${window.location.origin}${window.location.pathname}`, {
        name: destination.name,
        kind: destination.kind,
        lng: destination.lng,
        lat: destination.lat,
        avoidFreeways: avoidBack,
        klass: destination.klass,
        activity,
        ...(groupRoom ? { room: groupRoom } : {}),
      })
    : '';

  const priceNote = fuelFile
    ? `Fuel prices: ${fuelFile.attribution}. Updated ${fuelFile.prices_updated}; about 24 hours behind the pump.${offline ? ' From the copy saved on this device.' : ''}`
    : null;

  const sheetOpen = panel !== 'none';
  const driveSheetVisible = panel === 'drive' && !picking;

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

      <div className="group-stop-labels" aria-hidden="true">
        {groupStopPins.map((s) => (
          <span key={s.id} className="group-stop-pin" style={{ left: s.x, top: s.y }}>
            <StopGlyph type={s.type} size={16} />
          </span>
        ))}
        {draftPin && (
          <span className="pick-pin" style={{ left: draftPin.x, top: draftPin.y }}>
            <StopGlyph type={pickType} size={16} />
          </span>
        )}
      </div>

      <div className="friend-labels" aria-hidden="true">
        {friendLabels.map((f) => (
          <div key={f.id} className="friend-pin" style={{ left: f.x, top: f.y }}>
            <span className={`friend-pin__dot avatar--${avatarIndex(f.id)}`}>{initials(f.name)}</span>
            <span className="friend-pin__name">{f.name}</span>
          </div>
        ))}
      </div>

      {destPin && (
        <div className="dest-pin" style={{ left: destPin.x, top: destPin.y }} aria-hidden="true">
          <DestPinIcon size={38} />
        </div>
      )}

      <header className="top">
        {picking ? (
          <div className="pickbar">
            <div className="pickbar__head">
              <span className="pickbar__title">Request a stop</span>
              <button className="btn btn--ghost btn--sm" type="button" onClick={cancelPick}>Cancel</button>
            </div>
            <div className="stop-types" role="group" aria-label="Kind of stop">
              {STOP_TYPES.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  className={`stop-type ${pickType === t.type ? 'stop-type--on' : ''}`}
                  aria-pressed={pickType === t.type}
                  onClick={() => setPickType(t.type)}
                >
                  <StopGlyph type={t.type} size={18} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <p className="pickbar__hint">
              {pickPoint ? 'Tap somewhere else to move it.' : 'Tap the map near the route to place the stop.'}
            </p>
          </div>
        ) : (
          <>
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
              <button
                className={`searchbar__account ${account ? `avatar--${avatarIndex(account.id)} searchbar__account--in` : ''}`}
                type="button"
                aria-label={account ? `Account: ${account.name}` : 'Account'}
                onClick={() => { setAccountNotice(null); setPanel('account'); }}
              >
                {account ? initials(account.name) : <PersonIcon size={20} />}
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
          </>
        )}
      </header>

      {searching && !picking && (
        <SearchResults
          query={query}
          results={results}
          onPick={(d) => chooseDestination(d)}
          onClose={() => { setFocused(false); setQuery(''); }}
        />
      )}

      {driveSheetVisible && destination && routeResult && (
        <DriveSheet
          destination={destination}
          route={routeResult}
          activity={activity}
          onChangeActivity={changeActivity}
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
          groupStops={groupStops}
          groupCount={groupRoom && !offline ? Math.max(1, group.members.length) : undefined}
          onOpenGroup={groupRoom && !offline ? () => setPanel('group') : undefined}
          onOpenGarage={openGarage}
          onInvite={openInvite}
          onShowStops={() => { setAlertOpen(false); setStopsAccepted(true); }}
          onClose={closePlan}
        />
      )}

      {driveSheetVisible && destination && !routeResult && (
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
          activity={activity}
          onClose={() => setPanel('drive')}
        />
      )}

      {panel === 'account' && (
        <AccountSheet
          user={account}
          config={authConfig}
          notice={accountNotice}
          offline={offline}
          themePref={themePref}
          effectiveTheme={mapTheme}
          onTheme={changeThemePref}
          onUser={(u) => { applyAccount(u); setAccountNotice(null); }}
          onClose={() => { setAccountNotice(null); setPanel(destination ? 'drive' : 'none'); }}
        />
      )}

      {panel === 'group' && groupRoom && !offline && destination && routeResult && (
        <GroupSheet
          clientId={clientId}
          myName={myName}
          status={group.status}
          members={group.members}
          requests={group.requests}
          routeCoords={routeResult.coordinates}
          onRename={renameMe}
          onVote={(id, vote) => { void group.vote(id, vote); }}
          onPickStop={startPick}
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

      {picking && (
        <div className="pickfoot" role="region" aria-label="New stop request">
          {pickSnap ? (
            <>
              <div className="pickfoot__place">
                <span className="pickfoot__icon"><StopGlyph type={pickType} size={20} /></span>
                <div className="pickfoot__text">
                  <span className="pickfoot__title">{stopLabel(pickType)}</span>
                  <span className="pickfoot__sub">
                    {formatDistance(pickSnap.alongM)} along the route
                    {pickSnap.offRouteM > 200 ? ` · moved ${formatDistance(pickSnap.offRouteM)} to the road` : ''}
                  </span>
                </div>
              </div>
              {pickError && <p className="field__error" role="alert">{pickError}</p>}
              <div className="pickfoot__actions">
                <button className="btn btn--secondary" type="button" onClick={cancelPick}>Cancel</button>
                <button className="btn btn--primary" type="button" disabled={pickSending} onClick={() => { void sendPick(); }}>
                  {pickSending ? 'Sending…' : 'Send request'}
                </button>
              </div>
            </>
          ) : (
            <div className="pickfoot__empty">
              <span className="pickfoot__icon"><StopGlyph type={pickType} size={20} /></span>
              <p>Tap the map near the route to choose where the {stopLabel(pickType).toLowerCase()} goes.</p>
              <button className="btn btn--ghost btn--sm" type="button" onClick={cancelPick}>Cancel</button>
            </div>
          )}
        </div>
      )}

      <div className={`bottom ${searching || sheetOpen || picking || groupAlert ? 'bottom--hidden' : ''}`}>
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
          <button
            className="fab fab--small"
            type="button"
            onClick={toggleTheme}
            aria-label={mapTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {mapTheme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
          {!offline && (
            <button className="fab fab--report" type="button">
              <HazardIcon />
              Report
            </button>
          )}
        </div>
      </div>

      {groupAlert && (
        <GroupAlert kind={groupAlert.kind} request={groupAlert.request} onClose={() => setGroupAlert(null)} />
      )}
    </main>
  );
}
