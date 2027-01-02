import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  NO_OVERLAY, loadBasemap, setLayerGroupVisible, showBasemap, showHighways, showTerrain, showTracks4wd, showTrails,
  useMap,
  type MapOverlay, type RoadFeature,
} from '../map/useMap';
import { CONTOUR_LAYER_IDS, HILLSHADE_LAYER_ID, TRACKS4WD_LAYER_IDS } from '../map/style';
import { labelTransform, type StreetLabel } from '../map/labels';
import {
  MAX_POI_RESULTS, alreadyOnDriveText, findOnDrive, isDestinationSearch, loadFixture, loadTrailHeads, loadTowns,
  rankDestinations, toStreets, type Destination, type Street, type Town, type TrailHead,
} from '../data/streets';
import { matchStationHours } from '../data/hours';
import { loadPoiIndex, type PoiIndex } from '../data/pois';
import { loadMapLabelIndex, type MapLabelIndex } from '../data/mapLabels';
import { insideRoadCoverage, pendingHintPlacement, pinDestination, placeDestination, type HintBlock } from '../data/mapPin';
import { REGIONS, activeRegion, otherRegionFor, regionFor, saveRegion, type RegionId } from '../data/region';
import { appUrl } from '../data/base';
import { applyUpdate, isUpdateReady, subscribeUpdate } from '../data/update';
import { buildGraph, buildGraphChunked, MAX_ROUTE_STOPS, routeVia, type Graph, type RouteOptions, type RouteResult } from '../data/network';
import { NavigationSession, OFF_ROUTE_M, reachedStops, type ManeuverKind, type NavFix, type NavSnapshot } from '../data/navigation';
import type { TurnLane } from '../data/network';
import { cancelSpeech, loadVoiceMuted, primeVoices, saveVoiceMuted, speak, voiceAvailable } from '../data/voice';
import { loadWakePref, saveWakePref, wakeSupported } from '../data/wake';
import { loadTrails, type Trails, type TrailLine } from '../data/trails';
import { buildFastGraph, releaseFeatures, routeFastVia, type FastGraph } from '../data/fastgraph';
import { GraphWorkerClient } from '../data/graphPrewarm';
import {
  isPastDeparture, loadTransit, melbourneTime, melbourneTimeOn, planArriveByTransit, planToRoute, planTransitVia,
  type LeaveAt, type TransitNetwork, type TransitPlan,
} from '../data/transit';
import { fuelAlertToOpen, nextFuelStopAhead, planFuel, type FuelFile, type FuelPlan } from '../data/fuel';
import { buildInviteLink, readInviteFromHash } from '../data/invite';
import { decodeSos, sosCategory, type SosSignal } from '../data/sos';
import { readActiveSos } from '../data/sosStore';
import { GARAGE_KEY, loadGarage, saveGarage, type Garage } from '../data/garage';
import type { VehicleFile } from '../data/cars';
import { compassAngle, formatDistance, formatDuration, isUsableLocationFix, metresBetween, shouldUseLocationFix, type LngLat } from '../data/geo';
import { loadAddressIndex, type AddressIndex } from '../data/addresses';
import { SAVED_PLACES_KEY, loadPlaces, savePlaces, type SavedPlaces } from '../data/savedPlaces';
import {
  loadLocalSync, loadSyncDirty, loadSyncGarageBase, loadSyncOwner, loadSyncPlacesBase, loadSyncRev, saveSyncGarageBase,
  saveSyncOwner, saveSyncPlacesBase, saveSyncRev, setSyncDirty, syncCopyPending, type SyncSection,
} from '../data/sync';
import { SyncEngine } from '../data/syncEngine';
import {
  NAME_KEY, STOP_TYPES, alongRoute, avatarIndex, cleanName, getClientId, initials, isHostedRoom, loadName, makeRoomId,
  rememberedName, rememberHostedRoom, requesterName, requestRefusedText, saveName, stopLabel, takeNewResults, type Role, type StopRequest, type StopType,
} from '../data/group';
import { activityProfile, type Activity } from '../data/activity';
import {
  applyTheme, loadThemePref, resolveTheme, saveThemePref, systemPrefersDark, THEME_KEY, type ThemePref,
} from '../data/theme';
import {
  ACCOUNT_SYNC_KEY, AUTH_ERRORS, fetchAccountSync, fetchAuthConfig, fetchMe, pushAccountSync, readSharedAccount, renameAccount, shareAccountChange, takeAuthReturn,
  type AccountUser, type AuthConfig,
} from '../data/account';
import { useGroup } from '../useGroup';
import {
  AlertIcon, BrandMark, CarIcon, CloseIcon, CompassIcon, DestPinIcon, DiceIcon, FuelIcon, HazardIcon, HomeIcon, LayersIcon, LocateIcon,
  MinusIcon, MoonIcon, PersonIcon, PlusIcon, RecordIcon, StateIcon, StopGlyph, SunIcon, TransitIcon, WorkIcon,
} from '../components/icons';
import { loadVisits, luckyDip, luckyPlaces, recordVisit, saveVisits, type LuckyPick, type Visit } from '../data/visits';
import { LuckyDipDialog } from './LuckyDipDialog';
import { ActivityRow, LeavePicker } from '../components/TravelControls';
import { applyLive, fetchLive } from '../data/ptlive';
import { loadPtMode, savePtMode } from '../data/ptMode';
import { SearchResults } from './SearchResults';
import { BackToResultsBar, DriveSheet, RouteStops, type LiveCheck } from './DriveSheet';
import { FuelAlert } from './FuelAlert';
import { GarageSheet } from './GarageSheet';
import { InviteSheet } from './InviteSheet';
import { DataStatus } from '../components/DataStatus';
import { GroupSheet } from './GroupSheet';
import { GroupAlert } from './GroupAlert';
import { AccountSheet } from './AccountSheet';
import { FriendsSheet } from './FriendsSheet';
import { useFriends } from '../useFriends';
import { useSosRelay } from '../useSosRelay';
import { assessRouteTracks, loadTracks4wd, trackWarnings, type Tracks4wd } from '../data/tracks4wd';
import {
  HILLSHADE, centreElevation, elevationAt, loadContours, loadElevationGrid, routeElevation, type Contours, type ElevationGrid,
} from '../data/elevation';
import { loadLayerPrefs, saveLayerPrefs, type LayerPrefs } from '../data/layers';
import { useTrackRecording } from '../useTrackRecording';
import { useWakeLock } from '../useWakeLock';
import { LayersSheet, type LoadStatus } from '../components/LayersSheet';
import { TrackSheet } from '../components/TrackSheet';
import { SafetySheet } from './SafetySheet';
import {
  HAZARD_ALERT_AHEAD_M, HAZARD_AVOID_M, HAZARD_POLL_MS, HAZARD_TTL_MIN, HAZARD_LABEL,
  fetchHazards, hazardAgo, hazardRelayNote, hazardsAlongRoute, postHazard, routeBox, routePassesReport,
  type HazardKind, type HazardRelayState, type HazardReport,
} from '../data/hazards';

export type ScreenState = 'ready' | 'denied' | 'empty' | 'offline' | 'loading';

const ORIGIN: [number, number] = activeRegion.origin; // lng, lat — Melbourne CBD or Canberra
/** How much the "Scenic / back roads" switch multiplies motorway time in the router (scenic adds more). */
const FREEWAY_PENALTY = 4;
/** How close to the next planned fuel stop the guidance banner names it (the bar always does). */
const FUEL_STOP_ALERT_AHEAD_M = 2000;
type Panel = 'none' | 'drive' | 'garage' | 'invite' | 'group' | 'account' | 'layers' | 'tracks' | 'safety' | 'friends';

/** Short m:ss clock for the recording pill. */
function recClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A plain arrow for the live turn card; the instruction beside it carries the meaning. */
function turnGlyph(kind: ManeuverKind | 'straight'): string {
  switch (kind) {
    case 'left':
    case 'sharpLeft': return '←';
    case 'right':
    case 'sharpRight': return '→';
    case 'slightLeft': return '↖';
    case 'slightRight': return '↗';
    case 'uturn': return '↺';
    case 'arrive': return '●';
    case 'depart':
    case 'straight':
    default: return '↑';
  }
}

/** SVG path for one lane arrow of the lane strip, from an OpenStreetMap turn word. */
function laneArrowPath(word: string): string | null {
  switch (word) {
    case 'left': return 'M12 21V13q0-2-2-2H4M8 7l-4 4 4 4';
    case 'slight_left': return 'M13 21V10L6 3M11 3H6v5';
    case 'sharp_left': return 'M12 21V8H6M9 5L6 8l3 3';
    case 'right': return 'M12 21V13q0-2 2-2h6M16 7l4 4-4 4';
    case 'slight_right': return 'M11 21V10l7-7M13 3h5v5';
    case 'sharp_right': return 'M12 21V8h6M15 5l3 3-3 3';
    case 'through': return 'M12 21V3M7 8l5-5 5 5';
    case 'reverse': return 'M8 21V10a4 4 0 0 1 8 0v9M12 15l4 4 4-4';
    case 'merge_to_left': return 'M17 21L7 11M12 11H7v5';
    case 'merge_to_right': return 'M7 21l10-10M12 11h5v5';
    default: return null;
  }
}

/** Words for a lane's turns, for the screen reader. */
const LANE_WORD_LABEL: Record<string, string> = {
  left: 'left', slight_left: 'bear left', sharp_left: 'sharp left', through: 'straight',
  right: 'right', slight_right: 'bear right', sharp_right: 'sharp right', reverse: 'U-turn',
  merge_to_left: 'merge left', merge_to_right: 'merge right',
};

/**
 * Lane guidance strip: the turn lanes of the road under the driver for the next turn,
 * from OpenStreetMap `turn:lanes`. Shown only where the road is tagged.
 */
function LaneStrip({ lanes }: { lanes: TurnLane[] }) {
  const described = lanes
    .map((lane, i) => `lane ${i + 1} ${lane.length > 0 ? lane.map((w) => LANE_WORD_LABEL[w] ?? w.replace(/_/g, ' ')).join(' and ') : 'no arrow'}`)
    .join(', ');
  return (
    <div className="nav-banner__lanes">
      <div className="lane-strip" role="img" aria-label={`Lane guidance from map data: ${described}`}>
        {lanes.map((lane, i) => (
          <span key={i} className="lane-strip__lane">
            {lane.length === 0
              ? <span className="lane-strip__plain" aria-hidden="true" />
              : lane.map((word) => {
                const d = laneArrowPath(word);
                return d ? (
                  <svg key={word} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={d} />
                  </svg>
                ) : null;
              })}
          </span>
        ))}
      </div>
      <span className="lane-strip__note">Lanes from map data · OpenStreetMap</span>
    </div>
  );
}

export function MapScreen({ state }: { state: ScreenState }) {
  // A newer build waits on the device; the Reload notice below lets the user switch to it.
  const updateReady = useSyncExternalStore(subscribeUpdate, isUpdateReady);
  const [updateHidden, setUpdateHidden] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const labelsElRef = useRef<HTMLDivElement>(null);
  /** Names shown on the map, readable in the map click handler. */
  const shownLabelsRef = useRef<StreetLabel[]>([]);
  const [features, setFeatures] = useState<RoadFeature[]>([]);
  const [mapLabels, setMapLabels] = useState<MapLabelIndex | null>(null);
  const [streets, setStreets] = useState<Street[]>([]);
  const [towns, setTowns] = useState<Town[]>([]);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  /** The search the open plan came from, so the plan can go back to its results. Null when the plan did not come from a search. */
  const [planSearch, setPlanSearch] = useState<string | null>(null);
  /** Latest search text and focus state, read by the destination pick callback without re-creating it. */
  const queryRef = useRef(query);
  queryRef.current = query;
  const focusedRef = useRef(focused);
  focusedRef.current = focused;

  const [destination, setDestination] = useState<Destination | null>(null);
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const destinationRef = useRef<Destination | null>(null);
  destinationRef.current = destination;
  /** The browser's own position: the "you are here" dot and the default route start. */
  const [myLoc, setMyLoc] = useState<LngLat | null>(null);
  const myLocRef = useRef<LngLat | null>(myLoc);
  myLocRef.current = myLoc;
  /** Accuracy radius in metres of the fix behind myLoc (null when unknown). */
  const [myAcc, setMyAcc] = useState<number | null>(null);
  const myAccRef = useRef<number | null>(null);
  myAccRef.current = myAcc;
  /** The from point and accuracy of the last planned route, so a better fix can replan it. */
  const plannedFromRef = useRef<{ from: LngLat; acc: number | null } | null>(null);
  /** Why the browser has not given a position yet: permission blocked, or none available. */
  const [locError, setLocError] = useState<'denied' | 'unavailable' | null>(null);
  /** A chosen start point for routes; null means start from my location (Melbourne CBD when unknown). */
  const [startPlace, setStartPlace] = useState<Destination | null>(null);
  /** True while the search box is asking where the route starts. */
  const [pickingStart, setPickingStart] = useState(false);
  /** The browser position is the default start only when it is inside the mapped roads. */
  const myLocInCoverage = myLoc != null && insideRoadCoverage({ lng: myLoc[0], lat: myLoc[1] });
  const origin = useMemo<LngLat>(
    () => (startPlace ? [startPlace.lng, startPlace.lat] : myLocInCoverage && myLoc ? myLoc : ORIGIN),
    [startPlace, myLoc, myLocInCoverage],
  );
  const originRef = useRef<LngLat>(origin);
  originRef.current = origin;
  /** "My location", "Melbourne CBD" / "Canberra" (no usable location yet) or the chosen place name. */
  const originLabel = startPlace ? startPlace.name : myLocInCoverage ? 'My location' : activeRegion.originLabel;
  const startIsMyLocation = !startPlace && myLocInCoverage;
  /** Past trips for Lucky Dip: kept on this device only (no account copy). */
  const [visits, setVisits] = useState<Visit[]>(() => loadVisits());
  const visitsRef = useRef<Visit[]>(visits);
  visitsRef.current = visits;
  const [luckyOpen, setLuckyOpen] = useState(false);
  const [lucky, setLucky] = useState<LuckyPick | null>(null);
  const [luckyLoading, setLuckyLoading] = useState(false);
  const luckySeqRef = useRef(0);
  const [avoidBack, setAvoidBack] = useState(false);
  const avoidBackRef = useRef(avoidBack);
  avoidBackRef.current = avoidBack;
  /** "Prefer main roads": the car keeps to motorways and main roads over local streets. */
  const [preferMain, setPreferMain] = useState(false);
  const preferMainRef = useRef(preferMain);
  preferMainRef.current = preferMain;
  const [routeError, setRouteError] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [panel, setPanel] = useState<Panel>('none');
  /** An SOS decoded from a `#sos=` link, shown when the safety sheet opens. */
  const [receivedSos, setReceivedSos] = useState<SosSignal | null>(null);
  /** The SOS saved on this device, shown on the map so it can be reopened after a reload. */
  const [storedSos, setStoredSos] = useState<SosSignal | null>(() => readActiveSos());
  const [sosSheetActive, setSosSheetActive] = useState(false);
  const onSosActiveChange = useCallback((active: boolean) => {
    setSosSheetActive(active);
    if (!active) setStoredSos(null);
  }, []);
  /** Where closing the safety sheet goes back to: the drive plan, the map, or the usual place. */
  const [safetyReturn, setSafetyReturn] = useState<'auto' | 'drive' | 'none'>('auto');

  // ---- live guidance ----------------------------------------------------
  const [navActive, setNavActive] = useState(false);
  const [navSnap, setNavSnap] = useState<NavSnapshot | null>(null);
  const [navNotice, setNavNotice] = useState<string | null>(null);
  const [navMuted, setNavMuted] = useState(() => loadVoiceMuted());
  const navMutedRef = useRef(navMuted);
  navMutedRef.current = navMuted;
  /** "Keep screen on": the screen stays awake during guidance so GPS and speech keep running. */
  const [keepAwake, setKeepAwake] = useState(() => loadWakePref());
  const wakeOk = wakeSupported();
  /** True while the browser holds a screen wake lock: dropped on End, arrival or a hidden tab. */
  const wakeHeld = useWakeLock(navActive && keepAwake && !(navSnap?.arrived ?? false));
  /** Where the driver is, while guidance is running; null before the first fix. */
  const [driver, setDriver] = useState<{ lng: number; lat: number; heading: number | null } | null>(null);
  const navRef = useRef<NavigationSession | null>(null);
  const navWatchRef = useRef<number | null>(null);
  const navReroutingRef = useRef(false);
  const navTransientRef = useRef(false);
  /** "Keep my route": the planned route is held and no new route is planned while off it. */
  const [keepRoute, setKeepRoute] = useState(false);
  const keepRouteRef = useRef(false);
  /** True while the route in use is a new one planned after the driver left the planned route. */
  const [navDetoured, setNavDetoured] = useState(false);
  /** The route guidance started with, so "Keep my route" can go back to it. */
  const plannedRouteRef = useRef<RouteResult | null>(null);
  /** The last GPS fix given to the guidance session. */
  const navLastFixRef = useRef<NavFix | null>(null);
  /** True once a planned stop was reached (and dropped) in the current guidance run. */
  const navStopReachedRef = useRef(false);
  /** Counts reroute requests; a result from an older request is ignored. */
  const navRerouteSeqRef = useRef(0);
  const navHandlersRef = useRef<{ position: (p: GeolocationPosition) => void; error: (e: GeolocationPositionError) => void }>({
    position: () => {},
    error: () => {},
  });
  // ---- driver road reports (relay hazard reports) ------------------------
  /** Live "road closed" / "hazard" reports from the relay for the open route. */
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  /** 'ok': a relay answers; 'none': this copy has no relay; 'down': the relay does not answer; 'idle': not asked yet; 'outside': the route is not in Victoria, where reports are offered. */
  const [hazardRelay, setHazardRelay] = useState<HazardRelayState>('idle');
  /** Ticks when the reports are refreshed, so an expired report drops off the screen without a relay call. */
  const [hazardNow, setHazardNow] = useState(() => Date.now());
  const [reporting, setReporting] = useState<HazardKind | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [findingWay, setFindingWay] = useState(false);
  const hazardSeqRef = useRef(0);
  /** The banner buttons that disable themselves while they work, and the "Keep my route" button that follows a new way. */
  const reportBtnRefs = useRef<Record<HazardKind, HTMLButtonElement | null>>({ closure: null, hazard: null });
  const findWayRef = useRef<HTMLButtonElement | null>(null);
  const keepRouteBtnRef = useRef<HTMLButtonElement | null>(null);
  /** The guidance banner; it takes focus when the "Keep my route" button goes away. */
  const navBannerRef = useRef<HTMLElement | null>(null);
  /** True while the guidance banner shows the "Keep my route" button, so its removal can be seen. */
  const keepRouteShownRef = useRef(false);
  /** Which banner button is working ("Sending…" or "Looking…"), so focus can go back when it ends. */
  const bannerBusyRef = useRef<HazardKind | 'findway' | null>(null);
  const [invited, setInvited] = useState(false);
  /** True while the open drive came from an invite link; going Back then closes it. */
  const invitedRef = useRef(false);
  invitedRef.current = invited;
  const [stopsAccepted, setStopsAccepted] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [sheetH, setSheetH] = useState(0);
  const driveSheetRef = useRef<HTMLElement | null>(null);
  // Sheets opened from the plan (Garage, Safety, Invite, Group) close back to it. Remember
  // how far the plan body was scrolled so the driver's place is kept when they return.
  const planScrollRef = useRef<{ id: string; top: number } | null>(null);
  const [topH, setTopH] = useState(0);
  const topRef = useRef<HTMLElement | null>(null);

  const [garage, setGarage] = useState<Garage>(() => loadGarage());
  const garageActiveRef = useRef<string | null>(garage.activeId);
  garageActiveRef.current = garage.activeId;
  const [vehicles, setVehicles] = useState<VehicleFile | null>(null);
  const [vehiclesFailed, setVehiclesFailed] = useState(false);
  const [fuelFile, setFuelFile] = useState<FuelFile | null>(null);
  const [fuelFailed, setFuelFailed] = useState(false);
  const [highways, setHighways] = useState<RoadFeature[] | null>(null);
  /** State of the PMTiles basemap archive (whole-state water, parks, urban areas, rivers, roads). */
  const [basemapState, setBasemapState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [trailHeads, setTrailHeads] = useState<TrailHead[]>([]);
  const [addresses, setAddresses] = useState<AddressIndex | null>(null);
  const [pois, setPois] = useState<PoiIndex | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlaces>(() => loadPlaces());
  /** Which Home/Work chip asked for a place; the next picked result is saved there. */
  const [savingChip, setSavingChip] = useState<'home' | 'work' | null>(null);
  const addHomeChipRef = useRef<HTMLButtonElement>(null);
  const addWorkChipRef = useRef<HTMLButtonElement>(null);
  /** Ordered stops between the start and the destination. */
  const [viaStops, setViaStops] = useState<Destination[]>([]);
  const viaStopsRef = useRef<Destination[]>([]);
  /** A pin dropped by one click on an unnamed spot: a double click plans a route to it. */
  const [pendingPin, setPendingPin] = useState<Destination | null>(null);
  const pendingPinRef = useRef<Destination | null>(null);
  pendingPinRef.current = pendingPin;
  /** The last single click on the map (time and window pixels), to spot a double click. */
  const lastMapTapRef = useRef<{ t: number; x: number; y: number } | null>(null);
  const [addingStop, setAddingStop] = useState(false);
  /** Short message when the picked place is already the destination or a stop. */
  const [stopNotice, setStopNotice] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const safetyChipRef = useRef<HTMLButtonElement>(null);
  const safetyOpenerRef = useRef<HTMLElement | null>(null);
  /** The map button that opened the open Garage, Account, Layers, Tracks or Friends sheet. */
  const sheetOpenerRef = useRef<HTMLElement | null>(null);
  const rememberSheetOpener = useCallback(() => {
    const active = document.activeElement;
    sheetOpenerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, []);
  /**
   * True when the open sheet chain started at the Safety chip in the chip row. That chip
   * unmounts while any sheet is open, so the opener element is stale by the time Friends
   * or Account closes back to the map; focus goes to the new Safety chip instead.
   */
  const safetyChainRef = useRef(false);
  const keepSafetyChain = useCallback(() => {
    if (!sheetOpenerRef.current) safetyChainRef.current = true;
  }, []);
  const pickCancelRef = useRef<HTMLButtonElement>(null);
  const planSeqRef = useRef(0);
  const [trailLines, setTrailLines] = useState<TrailLine[] | null>(null);
  const [layerPrefs, setLayerPrefs] = useState<LayerPrefs>(() => loadLayerPrefs());
  const [tracksData, setTracksData] = useState<Tracks4wd | null>(null);
  const [tracksStatus, setTracksStatus] = useState<LoadStatus>('idle');
  /** Bumped by "Try again" in the layers panel; the loader effect restarts on it. */
  const [tracksAttempt, setTracksAttempt] = useState(0);
  const [contours, setContours] = useState<Contours | null>(null);
  const [terrainStatus, setTerrainStatus] = useState<LoadStatus>('idle');
  const [terrainAttempt, setTerrainAttempt] = useState(0);
  const [elevationGrid, setElevationGrid] = useState<ElevationGrid | null>(null);
  /** Same grid as state, readable inside route planning without waiting for a render. */
  const elevationGridRef = useRef<ElevationGrid | null>(null);
  const [centreEle, setCentreEle] = useState<number | null>(null);
  const [viewTrackId, setViewTrackId] = useState<string | null>(null);
  const tracker = useTrackRecording();
  const [transitPlan, setTransitPlan] = useState<TransitPlan | null>(null);
  /** Departure chosen in the public transport sheet; null means leave now. */
  const [leaveAt, setLeaveAt] = useState<LeaveAt | null>(null);
  const leaveAtRef = useRef<LeaveAt | null>(null);
  /** Control in the public transport picker to focus once the trip is planned again. */
  const pickerReturnRef = useRef<string | null>(null);
  /** True when the chosen date and time is the latest arrival ("Arrive by"), not the departure. */
  const [arriveBy, setArriveBy] = useState(false);
  const arriveByRef = useRef(false);

  // ---- activity, theme, account ------------------------------------------
  // Public transport mode: every trip is planned with trains, trams, buses and coaches.
  const [ptMode, setPtMode] = useState<boolean>(() => loadPtMode());
  const ptModeRef = useRef(ptMode);
  ptModeRef.current = ptMode;
  const [activity, setActivity] = useState<Activity>(() => (loadPtMode() ? 'pt' : 'car'));
  const activityRef = useRef(activity);
  activityRef.current = activity;
  // Live PTV check for the public transport plan on screen.
  const [liveCheck, setLiveCheck] = useState<LiveCheck>({ status: 'idle', updates: [] });
  const liveSeqRef = useRef(0);
  const [themePref, setThemePref] = useState<ThemePref>(() => loadThemePref());
  const [systemDark, setSystemDark] = useState(() => systemPrefersDark());
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig>({ local: true, google: false, facebook: false });
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  /** False while an online page load is still checking for an existing session. */
  const [authChecked, setAuthChecked] = useState(() => state === 'offline');
  const authCheckedRef = useRef(authChecked);
  authCheckedRef.current = authChecked;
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
  /** Popups waiting to be shown: one per settled request, first in line on screen. */
  const [groupAlerts, setGroupAlerts] = useState<{ kind: 'accepted' | 'declined'; request: StopRequest }[]>([]);
  const seenResultsRef = useRef<Set<string>>(new Set());
  const seededRoomRef = useRef<string | null>(null);
  /** True while a group result popup is on screen; Escape closes that popup first. */
  const groupAlertOpenRef = useRef(false);
  groupAlertOpenRef.current = groupAlerts.length > 0;
  /** Close button of the drive sheet shown while a route is loading or has no route. */
  const fallbackCloseRef = useRef<HTMLButtonElement>(null);

  // Offline means: the saved copy only. Drives, garage and fuel stops work; group
  // drives need the internet.
  const offline = state === 'offline';
  // SOS relay board (RAM only on the relay) and friends' live pins.
  const sosActive = !!storedSos || sosSheetActive;
  const sosRelay = useSosRelay(offline, sosActive);
  const friends = useFriends({ user: account, offline, myLoc, myAccuracy: myAcc, sosActive });

  // Closing or reloading the tab stops web SOS breadcrumbs: ask the browser to confirm.
  useEffect(() => {
    if (!sosActive) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [sosActive]);

  /** One region check per page load, on the first position fix. */
  const regionCheckedRef = useRef(false);
  /** Another region the person is now in (two fixes in a row), offered for a switch. */
  const [elsewhereRegion, setElsewhereRegion] = useState<RegionId | null>(null);
  const elsewhereRef = useRef<{ id: RegionId | null; count: number }>({ id: null, count: 0 });

  // The browser's position: the "you are here" dot, the default route start and the
  // distances in search. A laptop or desktop browser often gives a Wi-Fi fix 100 m or
  // more wide; it is used all the same. Without any fix the start falls back to the
  // region's default point (Melbourne CBD, or Canberra for the ACT pack).
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    let alive = true;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        if (!alive) return;
        const { latitude, longitude, accuracy } = p.coords;
        const next: LngLat = [longitude, latitude];
        if (!isUsableLocationFix(latitude, longitude, accuracy)) return;
        setLocError(null);
        // Runs on every fix, also one the position dot skips because the phone has not
        // moved: when two fixes in a row fall in the same other region, offer to switch
        // the map to it. One stray fix near a border does nothing.
        const other = otherRegionFor(longitude, latitude);
        const seen = elsewhereRef.current;
        if (other) {
          seen.count = seen.id === other ? seen.count + 1 : 1;
          seen.id = other;
          if (seen.count >= 2) setElsewhereRegion(other);
        } else if (seen.id !== null) {
          seen.id = null;
          seen.count = 0;
          setElsewhereRegion(null);
        }
        const acc = Number.isFinite(accuracy) ? accuracy : null;
        // Keep a precise fix when a vaguer one arrives near it; always take a tighter one.
        if (!shouldUseLocationFix(myLocRef.current, myAccRef.current, next, acc)) return;
        myLocRef.current = next;
        myAccRef.current = acc;
        setMyLoc(next);
        setMyAcc(acc);
        // First fix of this page load: when it is in another region that has its own map
        // pack, save that region and load again so every fixture comes from it. A drive
        // opened from an invite link stays on the map of its own region, so a friend in
        // another state can see the drive.
        if (!regionCheckedRef.current) {
          regionCheckedRef.current = true;
          const want = regionFor(longitude, latitude);
          const invited = readInviteFromHash(window.location.hash);
          const invitedRegion = invited ? regionFor(invited.lng, invited.lat) : null;
          if (want && want !== activeRegion.id && invitedRegion !== activeRegion.id) {
            saveRegion(want);
            window.location.reload();
          }
        }
      },
      (e) => {
        if (!alive) return;
        setLocError(e.code === 1 ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
    return () => {
      alive = false;
      if (typeof navigator !== 'undefined' && navigator.geolocation) navigator.geolocation.clearWatch(watch);
    };
  }, []);

  // Stay in the room while the drive is open, also while a new route or stop is being worked out:
  // replanning briefly clears routeResult, and leaving then would drop the person from the group
  // and settle open votes as if they had gone.
  const groupOn = !offline && !!groupRoom && !!destination;
  const group = useGroup({
    room: groupRoom,
    clientId,
    name: myName,
    role: groupRole,
    enabled: groupOn,
    fallback: origin,
  });

  const cbdGraphRef = useRef<Graph | null>(null);
  const fullGraphRef = useRef<Graph | null>(null);
  const activeGraphRef = useRef<FastGraph | null>(null);
  const trailsRef = useRef<Trails | null>(null);
  const trailsPromiseRef = useRef<Promise<Trails> | null>(null);
  const transitRef = useRef<TransitNetwork | null>(null);
  const transitPromiseRef = useRef<Promise<TransitNetwork> | null>(null);
  const highwayFeaturesRef = useRef<RoadFeature[] | null>(null);
  const highwayPromiseRef = useRef<Promise<RoadFeature[]> | null>(null);
  /** Background worker that builds and routes the state-wide car and trail graphs. */
  const prewarmRef = useRef<GraphWorkerClient | null>(null);
  const fuelPromiseRef = useRef<Promise<FuelFile> | null>(null);
  const fuelRef = useRef<FuelFile | null>(null);
  const vehiclesPromiseRef = useRef<Promise<VehicleFile> | null>(null);
  const alertedKeyRef = useRef<string | null>(null);

  // ---- account data sync: garage, Home and Work --------------------------

  const engineRef = useRef<SyncEngine | null>(null);
  /** Bumped on every sign-in, sign-out or account switch so old replies are ignored. */
  const accountEpochRef = useRef(0);
  const [syncLoadedId, setSyncLoadedId] = useState<string | null>(null);
  const [syncLoadError, setSyncLoadError] = useState<string | null>(null);
  const syncLoading = syncCopyPending(account?.id, syncLoadedId);
  // Checking for an existing session or loading its copy both lock local edits.
  const syncPending = syncLoading || (!account && !authChecked);

  const applyGarageData = useCallback((next: Garage) => {
    if (next.activeId !== garageActiveRef.current) {
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
    }
    setGarage(next);
    saveGarage(next);
  }, []);

  const applyPlacesData = useCallback((next: SavedPlaces) => {
    setSavedPlaces(next);
    savePlaces(next);
  }, []);

  const applyAccount = useCallback((user: AccountUser | null) => {
    const prevId = accountRef.current?.id ?? null;
    const nextId = user?.id ?? null;
    if (prevId !== nextId) accountEpochRef.current += 1;
    engineRef.current?.setAccount(user);
    accountRef.current = user;
    setAccount(user);
    if (user) {
      setSessionNotice(null);
      // A signed-in account carries its name into every group drive on this browser.
      setMyName(user.name);
      saveName(user.name);
    }
  }, []);

  /** A rejected or expired session stops syncing; the browser keeps its local copy. */
  const handleSessionExpired = useCallback(() => {
    applyAccount(null);
    shareAccountChange(null);
    setAccountNotice(null);
    setSessionNotice('Your session ended. Sign in again to sync your garage and saved places.');
  }, [applyAccount]);

  const engine = useMemo(() => new SyncEngine({
    fetchSync: fetchAccountSync,
    pushSync: pushAccountSync,
    storage: {
      loadLocal: loadLocalSync,
      loadOwner: loadSyncOwner,
      saveOwner: saveSyncOwner,
      loadDirty: loadSyncDirty,
      setDirty: setSyncDirty,
      loadGarageBase: loadSyncGarageBase,
      saveGarageBase: saveSyncGarageBase,
      loadPlacesBase: loadSyncPlacesBase,
      savePlacesBase: saveSyncPlacesBase,
      loadRev: loadSyncRev,
      saveRev: saveSyncRev,
    },
    applyLocal: ({ garage, places }) => {
      applyGarageData(garage);
      applyPlacesData(places);
    },
    onLoaded: setSyncLoadedId,
    onLoadError: setSyncLoadError,
    onSessionExpired: handleSessionExpired,
  }), [applyGarageData, applyPlacesData, handleSessionExpired]);
  engineRef.current = engine;

  /** Marks a changed section dirty and sends it once the account copy is loaded. */
  const pushSyncSection = useCallback((section: SyncSection, value: Garage | SavedPlaces): Promise<boolean> => {
    if (!accountRef.current && !authCheckedRef.current) return Promise.resolve(false);
    return engine.pushSection(section, value);
  }, [engine]);

  const syncLockedNow = useCallback(
    () => engine.isLocked() || (!accountRef.current && !authCheckedRef.current),
    [engine],
  );

  const syncNow = useCallback(() => engine.syncNow(), [engine]);

  useEffect(() => { engine.setOnline(!offline); }, [offline, engine]);
  useEffect(() => () => engine.dispose(), [engine]);

  // Base data: the CBD road fixture and the Victorian town list.
  useEffect(() => {
    loadFixture()
      .then((f) => { setFeatures(f.features); setStreets(toStreets(f)); })
      .catch(() => setStreets([]));
    loadTowns().then(setTowns).catch(() => setTowns([]));
    loadTrailHeads().then(setTrailHeads).catch(() => setTrailHeads([]));
    // State-wide map names: towns, water, mountains, waterfalls, parks, shops and roads.
    loadMapLabelIndex().then(setMapLabels).catch(() => {});
  }, []);

  // Addresses are 11 MB compressed: load them on the first query with a house number.
  useEffect(() => {
    if (addresses || !/\d/.test(query)) return;
    let alive = true;
    loadAddressIndex()
      .then((idx) => { if (alive) setAddresses(idx); })
      .catch(() => { /* no addresses: street and place search still work */ });
    return () => { alive = false; };
  }, [query, addresses]);

  // Shops and services are about 1 MB compressed: load them on the first real query.
  useEffect(() => {
    if (pois || !isDestinationSearch(query)) return;
    let alive = true;
    loadPoiIndex()
      .then((idx) => { if (alive) setPois(idx); })
      .catch(() => { /* no shop list: street and place search still work */ });
    return () => { alive = false; };
  }, [query, pois]);

  // ---- graph + routing -------------------------------------------------

  const ensureCbdGraph = useCallback(async (): Promise<Graph> => {
    if (cbdGraphRef.current) return cbdGraphRef.current;
    const f = await loadFixture();
    const graph = buildGraph(f.features, { twoWay: true });
    cbdGraphRef.current = graph;
    return graph;
  }, []);

  const ensureHighways = useCallback(async (): Promise<RoadFeature[]> => {
    if (highwayFeaturesRef.current) return highwayFeaturesRef.current;
    if (!highwayPromiseRef.current) {
      const loadRaw = () => fetch(appUrl('/fixtures/victoria-highways.geojson'))
        .then(async (r) => {
          if (!r.ok) throw new Error(`highways ${r.status}`);
          return await r.json();
        });
      // The 94 MB GeoJSON is too big for one browser cache entry (Cache Storage refuses
      // entries near 96 MB), so the saved copy keeps its 12 MB gzip copy and the browser
      // unpacks it here. Browsers without DecompressionStream, or a missing gzip copy,
      // fall back to the raw file when it is reachable.
      const loadGzip = (): Promise<unknown> => {
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no gzip support'));
        return fetch(appUrl('/fixtures/victoria-highways.geojson.gz'))
          .then(async (r) => {
            if (!r.ok) throw new Error(`highways ${r.status}`);
            if (!r.body) throw new Error('highways fixture has no body');
            const stream = r.body.pipeThrough(new DecompressionStream('gzip'));
            return await new Response(stream).json();
          });
      };
      highwayPromiseRef.current = loadGzip()
        .catch(() => loadRaw())
        .then((json) => {
          const roads = (json as { features: RoadFeature[] }).features;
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
    // Built in chunks so the page keeps painting and taking taps on a long trip.
    const graph = await buildGraphChunked([...f.features, ...hw], { twoWay: true });
    fullGraphRef.current = graph;
    setHighways(hw);
    return graph;
  }, [ensureHighways]);

  /** The trail and connector-road fixture: about 10 MB, fetched on the first ride or walk outside the CBD. */
  const ensureTrails = useCallback(async (): Promise<Trails> => {
    if (trailsRef.current) return trailsRef.current;
    if (!trailsPromiseRef.current) {
      trailsPromiseRef.current = loadTrails()
        .then((trails) => {
          trailsRef.current = trails;
          setTrailLines(trails.lines);
          return trails;
        })
        .catch((err) => { trailsPromiseRef.current = null; throw err; });
    }
    return trailsPromiseRef.current;
  }, []);

  /**
   * Long car route: use the pre-warmed worker graph when it is available, and fall
   * back to building the graph on the main thread when the worker is unsupported,
   * offline, failed, or the route needs the terrain elevation callback.
   */
  const routeLongCar = useCallback(async (
    from: LngLat, via: LngLat[], to: LngLat, options: RouteOptions,
  ): Promise<RouteResult | null> => {
    const client = prewarmRef.current;
    if (client && !options.elevation) {
      try {
        return await client.routeCar(from, via, to, options);
      } catch {
        // The worker is gone; the main-thread builder below still works.
      }
    }
    const graph = await ensureFullGraph();
    return routeVia(graph, from, via, to, options);
  }, [ensureFullGraph]);

  /** Compact graph for bikes and walkers outside the CBD: CBD streets, trunk roads, trails and their connector roads. */
  const ensureActiveGraph = useCallback(async (): Promise<FastGraph> => {
    if (activeGraphRef.current) return activeGraphRef.current;
    const [f, hw, trails] = await Promise.all([loadFixture(), ensureHighways(), ensureTrails()]);
    const graph = buildFastGraph([...f.features, ...hw, ...trails.features], { twoWay: true });
    // The compact graph keeps its own node list and chain shapes, so the per-way list can go.
    releaseFeatures(trails.features);
    activeGraphRef.current = graph;
    setHighways(hw);
    return graph;
  }, [ensureHighways, ensureTrails]);

  const ensureTransit = useCallback(async (): Promise<TransitNetwork> => {
    if (transitRef.current) return transitRef.current;
    if (!transitPromiseRef.current) {
      transitPromiseRef.current = loadTransit()
        .then((net) => { transitRef.current = net; return net; })
        .catch((err) => { transitPromiseRef.current = null; throw err; });
    }
    return transitPromiseRef.current;
  }, []);

  /**
   * Car route options. When "Scenic / back roads" is on, the router favours winding
   * roads and hills and penalises motorways. The height grid is loaded on demand for
   * the climbing bonus; without it, winding roads still get the bonus. "Prefer main
   * roads" keeps the car on motorways and main roads and charges local streets more
   * time in the choice. The two switches are mutually exclusive.
   */
  const carRouteOptions = useCallback(async (avoid: boolean, main: boolean): Promise<RouteOptions> => {
    if (avoid) {
      let grid = elevationGridRef.current;
      if (!grid) {
        try {
          grid = await loadElevationGrid();
          elevationGridRef.current = grid;
        } catch {
          grid = null;
        }
      }
      return {
        profile: 'car',
        freewayPenalty: FREEWAY_PENALTY,
        scenic: true,
        ...(grid ? { elevation: (lng: number, lat: number) => elevationAt(grid as ElevationGrid, lng, lat) } : {}),
      };
    }
    if (main) return { profile: 'car', preferMain: true };
    return { profile: 'car' };
  }, []);

  const plan = useCallback(async (dest: Destination, avoid: boolean, act: Activity, stops: Destination[] = viaStopsRef.current) => {
    const seq = ++planSeqRef.current;
    const current = () => seq === planSeqRef.current;
    setPlanning(true);
    setRouteError(null);
    // A route that is being worked out replaces the one on screen: never show the old
    // route, time or Start button under a new activity, switch or stop while planning.
    setRouteResult(null);
    setTransitPlan(null);
    const profile = activityProfile(act);
    const through = stops.length > 0 ? ` through ${stops.map((s) => s.name).join(', ')}` : '';
    try {
      const from = originRef.current;
      plannedFromRef.current = { from, acc: myAccRef.current };
      if (profile.id === 'pt') {
        // A region with no timetable says so instead of asking for a file that is not there.
        if (!activeRegion.hasTimetable) {
          setTransitPlan(null);
          setRouteResult(null);
          setRouteError(`Koro Maps does not have a public transport timetable for ${activeRegion.name} yet.`);
          return;
        }
        const net = await ensureTransit();
        if (!current()) return;
        const chosen = leaveAtRef.current;
        const when = chosen ? melbourneTimeOn(chosen.ymd, chosen.minutes) : melbourneTime();
        const viaPoints = stops.map((s): LngLat => [s.lng, s.lat]);
        const res = arriveByRef.current && chosen
          ? planArriveByTransit(net, from, viaPoints, [dest.lng, dest.lat], chosen, dest.name, 'your start point', stops.map((s) => s.name), melbourneTime())
          : planTransitVia(net, from, viaPoints, [dest.lng, dest.lat], when, dest.name, 'your start point', stops.map((s) => s.name));
        if (!current()) return;
        if (!res.ok) {
          setTransitPlan(null);
          setRouteResult(null);
          setRouteError(res.error);
        } else {
          setTransitPlan(res.plan);
          setRouteResult(planToRoute(res.plan));
        }
        return;
      }
      setTransitPlan(null);
      // Koro Maps has road data for the active region only. A pin or start outside it must
      // not be snapped to the nearest road of another region, which would draw a wrong route.
      if (
        !insideRoadCoverage(dest)
        || stops.some((s) => !insideRoadCoverage(s))
        || !insideRoadCoverage({ lng: from[0], lat: from[1] })
      ) {
        setRouteResult(null);
        setRouteError(
          insideRoadCoverage(dest)
            ? `No route from this start: Koro Maps plans routes on roads in ${activeRegion.name} only.`
            : dest.kind === 'pin'
              ? `No route to this pin: Koro Maps plans routes on roads in ${activeRegion.name} only.`
              : `No route to ${dest.name}: Koro Maps plans routes on roads in ${activeRegion.name} only.`,
        );
        return;
      }
      let result: RouteResult | null = null;
      const via = stops.map((s): LngLat => [s.lng, s.lat]);
      if (profile.id === 'car') {
        const carOptions = await carRouteOptions(avoid, preferMainRef.current);
        if (!current()) return;
        if (dest.kind === 'street' && stops.length === 0) {
          const graph = await ensureCbdGraph();
          if (!current()) return;
          result = routeVia(graph, from, via, [dest.lng, dest.lat], carOptions);
        } else {
          result = await routeLongCar(from, via, [dest.lng, dest.lat], carOptions);
          if (!current()) return;
        }
      } else if (dest.kind === 'street' && stops.length === 0) {
        // Short city trips stay on the CBD street graph, which is already loaded.
        const graph = await ensureCbdGraph();
        if (!current()) return;
        result = routeVia(graph, from, [], [dest.lng, dest.lat], { profile: profile.id, fixedSpeedKph: profile.avgKph ?? 5 });
      } else {
        const fastOptions = {
          profile: profile.id === 'roadbike' ? 'roadbike' as const : profile.id === 'walk' ? 'walk' as const : 'mtb' as const,
          fixedSpeedKph: profile.avgKph ?? 5,
        };
        const client = prewarmRef.current;
        let workerDone = false;
        if (client) {
          try {
            result = await client.routeActive(from, via, [dest.lng, dest.lat], fastOptions);
            workerDone = true;
          } catch {
            // Worker unavailable: build the compact graph on the main thread below.
          }
        }
        if (!workerDone) {
          const fast = await ensureActiveGraph();
          if (!current()) return;
          result = routeFastVia(fast, from, via, [dest.lng, dest.lat], fastOptions);
        } else if (result) {
          // The map's trail lines still come from the main-thread trail fixture. Let
          // them load after the route is drawn instead of making the first route wait.
          void ensureTrails().catch(() => {});
        }
      }
      if (!current()) return;
      if (!result) {
        setRouteResult(null);
        setRouteError(
          profile.id === 'car'
            ? (dest.kind !== 'street' || stops.length > 0
              ? `No driving route to ${dest.name}${through} on this map. The dev road network has Melbourne's city streets and Victoria's main highways and connecting roads only.`
              : `No driving route to ${dest.name} on this map.`)
            : profile.id === 'roadbike'
              ? `No road bike route to ${dest.name}${through} on the saved map. Road bikes stay on roads and sealed paths, and rough tracks, steps and motorway-only links are left out.`
              : `No ${profile.label.toLowerCase()} route to ${dest.name}${through} on the saved map. The saved trails and roads do not reach it without a motorway.`,
        );
      } else {
        setRouteResult(result);
      }
    } catch {
      if (!current()) return;
      setRouteResult(null);
      setTransitPlan(null);
      setRouteError('The map data could not load. Check your connection and try again.');
    } finally {
      if (current()) setPlanning(false);
    }
  }, [carRouteOptions, ensureActiveGraph, ensureCbdGraph, ensureTransit, ensureTrails, routeLongCar]);

  // The device position takes over the default start. If a drive is open and was planned
  // from the fallback centre, or from a vaguer fix than the one now known, plan that drive
  // again from the better position so the start, distance and route use it.
  useEffect(() => {
    if (!myLoc || startPlace || navActive || panel !== 'drive') return;
    const dest = destinationRef.current;
    const prev = plannedFromRef.current;
    if (!dest || !prev) return;
    if (metresBetween(prev.from, originRef.current) < 25) return;
    if (prev.acc != null && !(myAcc != null && myAcc < prev.acc * 0.75)) return;
    plannedFromRef.current = { from: originRef.current, acc: myAcc };
    const moved = { ...dest, distance: metresBetween(originRef.current, [dest.lng, dest.lat]) };
    destinationRef.current = moved;
    setDestination(moved);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    setRouteResult(null);
    void plan(moved, avoidBackRef.current, activityRef.current, viaStopsRef.current);
  }, [myLoc, myAcc, startPlace, navActive, panel, plan]);

  // ---- live guidance: GPS follow mode, spoken prompts, automatic reroute ---

  /** Ends guidance and puts the map back in free mode; the drive plan stays open. */
  const stopNavigation = useCallback(() => {
    if (navWatchRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(navWatchRef.current);
    }
    navWatchRef.current = null;
    navRef.current = null;
    navReroutingRef.current = false;
    navTransientRef.current = false;
    navRerouteSeqRef.current += 1;
    keepRouteRef.current = false;
    plannedRouteRef.current = null;
    navLastFixRef.current = null;
    navStopReachedRef.current = false;
    cancelSpeech();
    setNavActive(false);
    setNavSnap(null);
    setDriver(null);
    setNavNotice(null);
    setKeepRoute(false);
    setNavDetoured(false);
    setReportMsg(null);
    setReporting(null);
    setFindingWay(false);
  }, []);

  // Leaving the screen mid-drive releases the GPS watch and any speech in progress.
  useEffect(() => () => stopNavigation(), [stopNavigation]);

  /** A car route from any point to the open destination, through the same stops. `avoid` keeps the car away from a reported road. */
  const recalcFrom = useCallback(async (from: LngLat, avoid?: RouteOptions['avoid']): Promise<RouteResult | null> => {
    const dest = destinationRef.current;
    if (!dest) return null;
    const via = viaStopsRef.current.map((s): LngLat => [s.lng, s.lat]);
    const base = await carRouteOptions(avoidBackRef.current, preferMainRef.current);
    const carOptions: RouteOptions = avoid ? { ...base, avoid } : base;
    if (dest.kind === 'street' && via.length === 0) {
      const graph = await ensureCbdGraph();
      return routeVia(graph, from, via, [dest.lng, dest.lat], carOptions);
    }
    return routeLongCar(from, via, [dest.lng, dest.lat], carOptions);
  }, [carRouteOptions, ensureCbdGraph, routeLongCar]);

  const handleNavPosition = useCallback((pos: GeolocationPosition) => {
    const session = navRef.current;
    if (!session) return;
    if (navTransientRef.current) {
      navTransientRef.current = false;
      setNavNotice(null);
    }
    const c = pos.coords;
    const heading = typeof c.heading === 'number' && Number.isFinite(c.heading) ? c.heading : null;
    const speed = typeof c.speed === 'number' && Number.isFinite(c.speed) ? c.speed : null;
    const fix: NavFix = {
      lng: c.longitude,
      lat: c.latitude,
      heading,
      speedMps: speed,
      accuracyM: Number.isFinite(c.accuracy) ? c.accuracy : null,
      at: pos.timestamp > 0 ? pos.timestamp : Date.now(),
    };
    navLastFixRef.current = fix;
    const update = session.update(fix);
    const snap = update.snapshot;
    setDriver({ lng: c.longitude, lat: c.latitude, heading: update.heading ?? heading });
    setNavSnap(snap);
    // "Keep my route" lasts until the driver is back on the planned route.
    if (keepRouteRef.current && !update.arrived && snap.offRouteM <= OFF_ROUTE_M) {
      keepRouteRef.current = false;
      setKeepRoute(false);
      session.setKeepRoute(false);
    }
    // A stop the driver has reached is dropped from the drive, so a new route later does not
    // send the driver back to it. The stop is spoken once, before any turn prompt. Only a fix
    // on the route counts (see reachedStops): an off-route position projects onto the route
    // wherever is nearest, which can be past a stop the car never went to. Off-route fixes
    // are handled by the reroute, which keeps that stop.
    const spoken = [...update.announce];
    const stops = viaStopsRef.current;
    if (stops.length > 0 && !snap.arrived) {
      const hit = reachedStops(stops, session, snap);
      if (hit.length > 0) {
        const kept = stops.filter((s) => !hit.includes(s));
        viaStopsRef.current = kept;
        setViaStops(kept);
        navStopReachedRef.current = true;
        spoken.splice(0, 0, ...hit.map((s) => `You have reached your stop, ${s.name}.`));
      }
    }
    if (spoken.length > 0) speak(spoken.join(' '), { muted: navMutedRef.current });
    if (update.arrived) {
      if (navWatchRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(navWatchRef.current);
        navWatchRef.current = null;
      }
      return;
    }
    if (update.reroute && !navReroutingRef.current) {
      navReroutingRef.current = true;
      const seq = ++navRerouteSeqRef.current;
      setNavNotice('You are off the route. Finding a new way…');
      const from: LngLat = [c.longitude, c.latitude];
      recalcFrom(from)
        .then((result) => {
          navReroutingRef.current = false;
          const live = navRef.current;
          if (!live || seq !== navRerouteSeqRef.current) return;
          if (result) {
            live.adopt(result);
            setRouteResult(result);
            setNavNotice(null);
            setNavDetoured(true);
            setNavSnap(live.snapshot());
          } else {
            setNavNotice('No new route from here. Koro Maps keeps trying while you drive.');
          }
        })
        .catch(() => {
          navReroutingRef.current = false;
          if (navRef.current && seq === navRerouteSeqRef.current) setNavNotice('Could not load the map data to find a new route. Koro Maps keeps trying while you drive.');
        });
    }
  }, [recalcFrom]);

  const handleNavError = useCallback((err: GeolocationPositionError) => {
    if (!navRef.current) return;
    if (err.code === 1) {
      // Permission refused: stop cleanly and say how to turn it back on.
      stopNavigation();
      navTransientRef.current = false;
      setNavNotice('Location permission was refused, so live guidance stopped. Allow location for this site in your browser, then start again.');
      return;
    }
    navTransientRef.current = true;
    if (err.code === 2) {
      setNavNotice('Koro Maps cannot get a GPS fix right now. Move somewhere with a view of the sky.');
    } else {
      setNavNotice('Still waiting for a GPS fix. Keep the screen on and stay where the sky is visible.');
    }
  }, [stopNavigation]);

  navHandlersRef.current = { position: handleNavPosition, error: handleNavError };

  const startNavigation = useCallback(() => {
    const route = routeResult;
    const dest = destinationRef.current;
    if (!route || !dest || activityRef.current !== 'car') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setNavNotice('This browser cannot share your location, so live guidance is not available.');
      return;
    }
    if (navWatchRef.current != null) navigator.geolocation.clearWatch(navWatchRef.current);
    const session = new NavigationSession(route, { destination: [dest.lng, dest.lat] });
    navRef.current = session;
    plannedRouteRef.current = route;
    navLastFixRef.current = null;
    navStopReachedRef.current = false;
    navReroutingRef.current = false;
    navTransientRef.current = false;
    navRerouteSeqRef.current += 1;
    keepRouteRef.current = false;
    setKeepRoute(false);
    setNavDetoured(false);
    setNavSnap(session.snapshot());
    setDriver(null);
    setNavNotice(null);
    setReportMsg(null);
    setNavActive(true);
    setPanel('none');
    setPicking(false);
    setAddingStop(false);
    setSavingChip(null);
    setFocused(false);
    setQuery('');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    primeVoices();
    navWatchRef.current = navigator.geolocation.watchPosition(
      (p) => navHandlersRef.current.position(p),
      (e) => navHandlersRef.current.error(e),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20_000 },
    );
  }, [routeResult]);

  // Ending guidance after a stop was reached: the stop has left the drive, so the plan is
  // worked out again from where the car is now to the destination (and any stops still
  // to come). Without this the drive sheet showed the old route through the passed stop
  // and the full distance from the original start. After arrival the plan stays as it is.
  const endNavigation = useCallback(() => {
    const fix = navLastFixRef.current;
    const afterStop = navStopReachedRef.current;
    const arrived = navSnap?.arrived === true;
    stopNavigation();
    const dest = destinationRef.current;
    if (!dest) {
      setPanel('none');
      return;
    }
    setPanel('drive');
    if (!afterStop || !fix || arrived) return;
    // The trip goes on from where the car is, so a chosen start place is dropped: the start
    // is my location again and the distance to the destination is measured from the car.
    if (startPlace) {
      setStartPlace(null);
      const moved = { ...dest, distance: metresBetween([fix.lng, fix.lat], [dest.lng, dest.lat]) };
      destinationRef.current = moved;
      setDestination(moved);
      plannedFromRef.current = { from: [fix.lng, fix.lat], acc: myAccRef.current };
    }
    const seq = ++planSeqRef.current;
    void recalcFrom([fix.lng, fix.lat]).then((result) => {
      if (seq !== planSeqRef.current || destinationRef.current?.id !== dest.id) return;
      if (result) setRouteResult(result);
    });
  }, [stopNavigation, recalcFrom, navSnap, startPlace]);

  // "Until I arrive" shares end when live guidance ends, however it ends (End or Done,
  // Escape, a refused location, a new destination, closing the plan) and on arrival.
  const navWasActiveRef = useRef(false);
  const navArrived = navSnap?.arrived === true;
  useEffect(() => {
    if (navActive) {
      navWasActiveRef.current = true;
      if (navArrived) void friends.stopArriveShares();
      return;
    }
    if (!navWasActiveRef.current) return;
    navWasActiveRef.current = false;
    void friends.stopArriveShares();
  }, [navActive, navArrived, friends.stopArriveShares]);

  const toggleNavMute = useCallback(() => {
    setNavMuted((prev) => {
      const next = !prev;
      saveVoiceMuted(next);
      if (next) cancelSpeech();
      return next;
    });
  }, []);

  const toggleKeepAwake = useCallback(() => {
    setKeepAwake((prev) => {
      const next = !prev;
      saveWakePref(next);
      return next;
    });
  }, []);

  /**
   * "Keep my route": goes back to the planned route when the app has planned a new one,
   * and holds the planned route (no new route is planned) until the driver is back on it.
   * Pressing it again while held allows a new route.
   */
  const toggleKeepRoute = useCallback(() => {
    const session = navRef.current;
    if (!session) return;
    const next = !keepRouteRef.current;
    // A reroute still loading belongs to the old choice.
    navRerouteSeqRef.current += 1;
    navReroutingRef.current = false;
    keepRouteRef.current = next;
    setKeepRoute(next);
    session.setKeepRoute(next);
    if (!next) return;
    const planned = plannedRouteRef.current;
    if (!navDetoured || !planned) return;
    setNavNotice(null);
    setNavDetoured(false);
    setRouteResult(planned);
    const snap = session.adopt(planned, navLastFixRef.current ?? undefined);
    if (snap.offRouteM <= OFF_ROUTE_M) {
      // Already on the planned route: nothing to hold.
      keepRouteRef.current = false;
      setKeepRoute(false);
      session.setKeepRoute(false);
    }
    setNavSnap(snap);
  }, [navDetoured]);

  // ---- driver road reports on the route ----------------------------------

  /** Reports on the open route, at least a little ahead of the route start or the driver, nearest first. */
  const routeHazards = useMemo(() => {
    if (!routeResult || !destination || activity !== 'car') return [];
    return hazardsAlongRoute(hazards, routeResult.coordinates, {
      fromM: navActive && navSnap ? navSnap.alongM : 0,
      now: hazardNow,
    });
  }, [hazards, routeResult, destination, activity, navActive, navSnap, hazardNow]);
  /** The nearest report ahead during guidance, when it is close enough for the banner. */
  const aheadHazard = navActive && !(navSnap?.arrived ?? false) && routeHazards.length > 0 && routeHazards[0].aheadM <= HAZARD_ALERT_AHEAD_M
    ? routeHazards[0]
    : null;
  // A car route is needed for reports, and only the open plan and live guidance ask for them.
  const hazardsWanted = !offline && !!routeResult && !!destination && activity === 'car' && (navActive || panel === 'drive');

  // Ask the relay for reports on the open route once, then again every 30 seconds during
  // guidance (new reports from other drivers) and every minute on the open plan.
  useEffect(() => {
    if (!hazardsWanted || !routeResult) return;
    const box = routeBox(routeResult.coordinates);
    if (!box) {
      // The route is outside Victoria, where road reports cover: never ask the relay.
      setHazardRelay('outside');
      setHazards([]);
      return;
    }
    let alive = true;
    const load = () => {
      const seq = ++hazardSeqRef.current;
      void fetchHazards(box).then((res) => {
        if (!alive || seq !== hazardSeqRef.current) return;
        setHazardNow(Date.now());
        if (res.ok) {
          setHazardRelay('ok');
          setHazards(res.hazards);
        } else {
          setHazardRelay(res.reason === 'no-relay' ? 'none' : 'down');
          setHazards([]);
        }
      });
    };
    load();
    const timer = setInterval(load, navActive ? HAZARD_POLL_MS : 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [hazardsWanted, routeResult, navActive, offline]);

  // A closed plan or a new destination drops the old reports and report message.
  useEffect(() => {
    if (destination && routeResult) return;
    hazardSeqRef.current += 1;
    setHazards([]);
    setHazardRelay('idle');
    setReportMsg(null);
  }, [destination, routeResult]);

  // "Sending…" disables the pressed report button, and "Looking…" disables "Find a new way".
  // A focused button that becomes disabled drops keyboard focus to the page body. When the
  // work ends, put focus back on the button that started it; after a new way was planned
  // the alert and its button are gone, so focus goes to the new "Keep my route" button.
  useEffect(() => {
    const busy: HazardKind | 'findway' | null = reporting ?? (findingWay ? 'findway' : null);
    if (busy) {
      bannerBusyRef.current = busy;
      return;
    }
    const was = bannerBusyRef.current;
    if (was == null) return;
    bannerBusyRef.current = null;
    const frame = requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      let back: HTMLButtonElement | null = null;
      if (was === 'findway') {
        const find = findWayRef.current;
        back = find && find.isConnected && !find.disabled ? find : (keepRouteBtnRef.current?.isConnected ? keepRouteBtnRef.current : null);
      } else {
        const btn = reportBtnRefs.current[was];
        back = btn && btn.isConnected && !btn.disabled ? btn : null;
      }
      back?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [reporting, findingWay]);

  // "Keep my route" goes away when the driver is back on the planned route: after a press,
  // or when the hold ends by itself as the driver comes back within 45 m of the planned
  // route. A focused button that goes away drops keyboard focus to the page body. Keep
  // focus in the guidance banner then: on the "Find a new way" button when the hazard alert
  // is back, else on the banner itself. If the button stays, or focus is somewhere else,
  // it is left alone.
  const keepRouteShown = navActive && !!navSnap && !navSnap.arrived && (keepRoute || navDetoured || navSnap.offRoute);
  useEffect(() => {
    if (keepRouteShown) {
      keepRouteShownRef.current = true;
      return;
    }
    if (!keepRouteShownRef.current) return;
    keepRouteShownRef.current = false;
    const frame = requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const find = findWayRef.current;
      if (find && find.isConnected && !find.disabled) {
        find.focus();
        return;
      }
      navBannerRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [keepRouteShown]);

  /** Sends "Road closed" or "Hazard" for where the driver is now. */
  const sendReport = useCallback(async (kind: HazardKind) => {
    if (reporting) return;
    const fix = navLastFixRef.current;
    if (!fix) {
      setReportMsg('Waiting for a GPS fix. A report uses where you are.');
      return;
    }
    setReporting(kind);
    setReportMsg(null);
    const res = await postHazard(kind, { lng: fix.lng, lat: fix.lat }, clientId);
    setReporting(null);
    if (!res.ok) {
      setReportMsg(res.error);
      if (res.error.includes('no relay')) setHazardRelay('none');
      return;
    }
    const label = res.report.kind === 'closure' ? 'road closed' : 'hazard';
    setReportMsg(
      res.confirmed
        ? `Thank you. Another driver already reported this ${label} here, so your report confirms it.`
        : `Thank you. Other drivers on this relay see the ${label} for ${HAZARD_TTL_MIN[res.report.kind]} minutes.`,
    );
    const box = routeResult ? routeBox(routeResult.coordinates) : null;
    if (!box) return;
    const fresh = await fetchHazards(box);
    if (fresh.ok) {
      setHazardRelay('ok');
      setHazards(fresh.hazards);
      setHazardNow(Date.now());
    }
  }, [reporting, clientId, routeResult]);

  /** Plans a new way from the driver's position that keeps away from a reported spot, and uses it when there is one. */
  const findNewWay = useCallback(async (report: HazardReport) => {
    const session = navRef.current;
    const fix = navLastFixRef.current;
    if (!session || !fix || findingWay || navReroutingRef.current) return;
    setFindingWay(true);
    navReroutingRef.current = true;
    const seq = ++navRerouteSeqRef.current;
    const label = report.kind === 'closure' ? 'road closure' : 'hazard';
    setNavNotice(`Looking for a way around the ${label}…`);
    try {
      const result = await recalcFrom([fix.lng, fix.lat], {
        points: [[report.lng, report.lat]],
        radiusM: HAZARD_AVOID_M[report.kind],
      });
      navReroutingRef.current = false;
      setFindingWay(false);
      const live = navRef.current;
      if (!live || seq !== navRerouteSeqRef.current) return;
      if (!result) {
        setNavNotice('No new route from here. Koro Maps keeps your route.');
        return;
      }
      // With no other way through, the new route still passes the reported spot: keep the route.
      if (routePassesReport(report, result.coordinates)) {
        setNavNotice(`No other way around this ${label} on the saved map. Your route is unchanged.`);
        return;
      }
      live.adopt(result);
      setRouteResult(result);
      setNavNotice(null);
      setNavDetoured(true);
      setNavSnap(live.snapshot());
    } catch {
      navReroutingRef.current = false;
      setFindingWay(false);
      if (navRef.current && seq === navRerouteSeqRef.current) setNavNotice('Could not load the map data to find a new way.');
    }
  }, [findingWay, recalcFrom]);

  // Escape ends guidance, like closing the plan.
  useEffect(() => {
    if (!navActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      endNavigation();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navActive, endNavigation]);

  const leaveGroup = useCallback(() => {
    setGroupRoom(null);
    setPicking(false);
    setPickPoint(null);
    setPickError(null);
    setPickSending(false);
    setGroupAlerts([]);
    seenResultsRef.current = new Set();
    seededRoomRef.current = null;
  }, []);

  /** Sets where the next route starts: a chosen place, or null for the device position. */
  const applyStart = useCallback((place: Destination | null) => {
    const loc = myLocRef.current;
    const locUsable = loc != null && insideRoadCoverage({ lng: loc[0], lat: loc[1] });
    const next: LngLat = place ? [place.lng, place.lat] : locUsable && loc ? loc : ORIGIN;
    setStartPlace(place);
    originRef.current = next;
    setPickingStart(false);
    setQuery('');
    setFocused(false);
    setAddingStop(false);
    setSavingChip(null);
    setStopNotice(null);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    // The result button (or "Use my location") is gone with the closed search, so focus is
    // on the page body. With no drive plan open, put it on the map as closing the search
    // does, so the keyboard keeps working; an open plan keeps its own close button.
    requestAnimationFrame(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const planClose = document.querySelector<HTMLElement>('section.sheet[aria-label="Drive plan"] .sheet__close');
      if (planClose) {
        planClose.focus();
        return;
      }
      mapEl.current?.focus({ preventScroll: true });
    });
    const dest = destinationRef.current;
    if (!dest) return;
    const moved = { ...dest, distance: metresBetween(next, [dest.lng, dest.lat]) };
    destinationRef.current = moved;
    setDestination(moved);
    if (panel === 'drive') {
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
      setRouteResult(null);
      void plan(moved, avoidBackRef.current, activityRef.current, viaStopsRef.current);
    }
  }, [panel, plan]);

  const openStartPick = useCallback(() => {
    setPickingStart(true);
    setSavingChip(null);
    setAddingStop(false);
    setStopNotice(null);
    setQuery('');
    setFocused(true);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, []);

  /** Makes the open destination the start and asks where to go from there. */
  const startFromHere = useCallback(() => {
    const dest = destinationRef.current;
    if (!dest) return;
    leaveGroup();
    stopNavigation();
    planSeqRef.current += 1;
    setStartPlace(dest);
    originRef.current = [dest.lng, dest.lat];
    if (window.location.hash.startsWith('#drive=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    viaStopsRef.current = [];
    setViaStops([]);
    setPendingPin(null);
    destinationRef.current = null;
    setDestination(null);
    setPlanSearch(null);
    setRouteResult(null);
    setRouteError(null);
    setTransitPlan(null);
    setPlanning(false);
    setStopsAccepted(false);
    setAlertOpen(false);
    setInvited(false);
    invitedRef.current = false;
    alertedKeyRef.current = null;
    setAddingStop(false);
    setStopNotice(null);
    setPickingStart(false);
    setSavingChip(null);
    setPanel('none');
    setQuery('');
    setFocused(true);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, [leaveGroup, stopNavigation]);

  const chooseDestination = useCallback((dest: Destination, byInvite = false, avoid = avoidBack, act = activity) => {
    setPendingPin(null);
    lastMapTapRef.current = null;
    if (pickingStart) {
      applyStart(dest);
      return;
    }
    if (addingStop && destination && !byInvite) {
      const match = findOnDrive(destination, viaStopsRef.current, dest);
      if (match) {
        setStopNotice(alreadyOnDriveText(dest, match));
        return;
      }
      if (viaStopsRef.current.length >= MAX_ROUTE_STOPS) return;
      const next = [...viaStopsRef.current, dest];
      viaStopsRef.current = next;
      setViaStops(next);
      setAddingStop(false);
      setStopNotice(null);
      setFocused(false);
      setQuery('');
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
      setRouteResult(null);
      void plan(destination, avoidBack, activity, next);
      return;
    }
    if (savingChip) {
      if (!syncLockedNow()) {
        const next = { ...savedPlaces, [savingChip]: dest };
        setSavedPlaces(next);
        savePlaces(next);
        void pushSyncSection('places', next);
      }
      setSavingChip(null);
    }
    // Remember the search the picked result came from, so the plan can go Back to results.
    // Picks from anywhere else (Lucky Dip, Home/Work, a map pin, an invite) clear it.
    setPlanSearch(
      !byInvite && !savingChip && focusedRef.current && queryRef.current.trim().length >= 2 ? queryRef.current : null,
    );
    // A new destination is a new drive: leave the live group instead of keeping
    // the room while the friends in it still follow the old destination.
    if (!byInvite) leaveGroup();
    stopNavigation();
    setAddingStop(false);
    setStopNotice(null);
    viaStopsRef.current = [];
    setViaStops([]);
    setFocused(false);
    setQuery('');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setDestination(dest);
    // Lucky Dip remembers the place on this device; there is no account copy.
    const nextVisits = recordVisit(visitsRef.current, dest, Date.now());
    visitsRef.current = nextVisits;
    setVisits(nextVisits);
    saveVisits(nextVisits);
    setInvited(byInvite);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    setRouteResult(null);
    leaveAtRef.current = null;
    setLeaveAt(null);
    arriveByRef.current = false;
    setArriveBy(false);
    setPanel('drive');
    void plan(dest, avoid, act, []);
  }, [plan, avoidBack, activity, savingChip, savedPlaces, addingStop, destination, leaveGroup, stopNavigation, pushSyncSection, syncLockedNow, pickingStart, applyStart]);

  const pickLucky = useCallback(async (excludeId: string | null) => {
    const seq = ++luckySeqRef.current;
    setLucky(null);
    if (visitsRef.current.length === 0) {
      setLuckyLoading(false);
      return;
    }
    setLuckyLoading(true);
    // Shops and services load on demand, like search: the first Lucky Dip waits
    // for them, then later spins reuse the loaded list.
    let poiIndex = pois;
    if (!poiIndex) {
      try {
        poiIndex = await loadPoiIndex();
        setPois(poiIndex);
      } catch {
        poiIndex = null;
      }
    }
    if (seq !== luckySeqRef.current) return;
    const places = luckyPlaces(towns, trailHeads, poiIndex);
    setLucky(luckyDip(visitsRef.current, places, Math.random, excludeId));
    setLuckyLoading(false);
  }, [pois, towns, trailHeads]);

  const openLucky = useCallback(() => {
    setQuery('');
    setFocused(false);
    setAddingStop(false);
    setStopNotice(null);
    setLuckyOpen(true);
    void pickLucky(null);
  }, [pickLucky]);

  const spinLucky = useCallback(() => {
    if (luckyLoading) return;
    void pickLucky(lucky?.destination.id ?? null);
  }, [luckyLoading, pickLucky, lucky?.destination.id]);

  const closeLucky = useCallback(() => {
    luckySeqRef.current += 1;
    setLuckyOpen(false);
    setLuckyLoading(false);
    // Closing the dialog puts keyboard focus back on the search bar that opened it.
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, []);

  const planLucky = useCallback(() => {
    if (!lucky) return;
    setLuckyOpen(false);
    const dest = lucky.destination;
    // A new pick has no stored distance; work it out from the start point so the
    // plan header does not read "0 m from you".
    chooseDestination({ ...dest, distance: metresBetween(originRef.current, [dest.lng, dest.lat]) });
  }, [lucky, chooseDestination]);

  const pickSavedPlace = useCallback((slot: 'home' | 'work') => {
    if (syncLockedNow()) return;
    const saved = savedPlaces[slot];
    if (saved) {
      setSavingChip(null);
      // Work the distance out from the current start point, so the plan header is right
      // when the start is My location or a chosen place.
      chooseDestination({ ...saved, distance: metresBetween(originRef.current, [saved.lng, saved.lat]) });
      return;
    }
    setSavingChip(slot);
    setQuery('');
    setFocused(true);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, [savedPlaces, chooseDestination, syncLockedNow]);

  /** Clears a saved Home or Work from this device (and from the account copy when signed in). */
  const removeSavedPlace = useCallback((slot: 'home' | 'work') => {
    if (syncLockedNow()) return;
    if (!savedPlaces[slot]) return;
    const next = { ...savedPlaces, [slot]: null };
    setSavedPlaces(next);
    savePlaces(next);
    void pushSyncSection('places', next);
    if (savingChip === slot) setSavingChip(null);
    // The Remove button disappears and the "Add Home" or "Add Work" chip takes its
    // place. Put focus on that chip instead of dropping it on the page body.
    requestAnimationFrame(() => (slot === 'home' ? addHomeChipRef.current : addWorkChipRef.current)?.focus());
  }, [savedPlaces, savingChip, pushSyncSection, syncLockedNow]);

  const toggleBackRoads = useCallback(() => {
    if (!destination || activity !== 'car') return;
    const next = !avoidBack;
    setAvoidBack(next);
    // Scenic / back roads and Prefer main roads pull the other way: one switch at a time.
    if (next) {
      setPreferMain(false);
      preferMainRef.current = false;
    }
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    void plan(destination, next, activity);
  }, [activity, avoidBack, destination, plan]);

  const toggleMainRoads = useCallback(() => {
    if (!destination || activity !== 'car') return;
    const next = !preferMain;
    setPreferMain(next);
    preferMainRef.current = next;
    // Prefer main roads and Scenic / back roads pull the other way: one switch at a time.
    if (next && avoidBack) {
      setAvoidBack(false);
      avoidBackRef.current = false;
    }
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    void plan(destination, next ? false : avoidBack, activity);
  }, [activity, avoidBack, destination, plan, preferMain]);

  /** Switching activity keeps the destination and recalculates the route, time and fuel rules. */
  const changeActivity = useCallback((next: Activity) => {
    if (next === activity) return;
    pickerReturnRef.current = null;
    setActivity(next);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    if (destination) void plan(destination, avoidBack, next);
  }, [activity, avoidBack, destination, plan]);

  /** Replans when the public transport departure date or time is changed. */
  const changeLeaveAt = useCallback((next: LeaveAt | null, focusLabel?: string) => {
    // The sheet is rebuilt after a picker change: DriveSheet puts the picker back in view
    // and focus on the control that was used (or on "15 minutes later").
    pickerReturnRef.current = focusLabel ?? (next === null ? '15 minutes later' : null);
    leaveAtRef.current = next;
    setLeaveAt(next);
    if (destination) void plan(destination, avoidBack, activity);
  }, [destination, avoidBack, activity, plan]);

  // A "leave now" public transport plan is worked out from the clock when it is made.
  // When the phone has been locked or the app was in the background, plan again from
  // the live clock as the screen comes back, so the times are not stale or already gone.
  // A chosen departure date and time is left alone.
  useEffect(() => {
    if (panel !== 'drive' || activity !== 'pt' || leaveAt !== null) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const dest = destinationRef.current;
      if (dest) void plan(dest, avoidBackRef.current, 'pt', viaStopsRef.current);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [plan, panel, activity, leaveAt]);

  /**
   * Switches between "Leave at" and "Arrive by". With no date and time chosen yet,
   * "Arrive by" starts from 90 minutes ahead rounded up to five minutes, so most trips
   * have a target that works. Back on "Leave at", a time that has already gone (for
   * example 04:30 picked as an arrival time) returns to leaving now. The open trip is
   * planned again.
   */
  const changeArriveBy = useCallback((next: boolean) => {
    if (next === arriveByRef.current) return;
    arriveByRef.current = next;
    pickerReturnRef.current = next ? 'Arrive by' : 'Leave at';
    setArriveBy(next);
    const now = melbourneTime();
    if (next && leaveAtRef.current === null) {
      const seeded = { ymd: now.ymd, minutes: Math.min(1439, Math.ceil((now.minutes + 90) / 5) * 5) };
      leaveAtRef.current = seeded;
      setLeaveAt(seeded);
    }
    if (!next && leaveAtRef.current && isPastDeparture(leaveAtRef.current, now)) {
      leaveAtRef.current = null;
      setLeaveAt(null);
    }
    if (destinationRef.current && activityRef.current === 'pt') {
      void plan(destinationRef.current, avoidBackRef.current, 'pt');
    }
  }, [plan]);

  /** Turns public transport mode on or off, saves it, and replans the open trip. */
  const changePtMode = useCallback((next: boolean) => {
    savePtMode(next);
    ptModeRef.current = next;
    setPtMode(next);
    const act: Activity = next ? 'pt' : 'car';
    if (!next && arriveByRef.current) {
      arriveByRef.current = false;
      setArriveBy(false);
    }
    if (next) {
      setAvoidBack(false);
      avoidBackRef.current = false;
      setPreferMain(false);
      preferMainRef.current = false;
    }
    if (act !== activityRef.current) {
      setActivity(act);
      activityRef.current = act;
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
      if (destinationRef.current) void plan(destinationRef.current, next ? false : avoidBackRef.current, act);
    }
  }, [plan]);

  // Live PTV check: when online, ask the relay for live departures near the start and
  // match them to the ride legs of the plan on screen. The saved timetable gives the
  // plan; live updates only correct a departure time or mark a cancellation.
  useEffect(() => {
    if (activeRegion.id !== 'vic' || activity !== 'pt' || !transitPlan || !destination || transitPlan.walkOnly || transitPlan.rides === 0) {
      // Live departures come from the PTV API (Victoria only).
      liveSeqRef.current += 1;
      setLiveCheck((prev) => (prev.status === 'idle' && prev.updates.length === 0 ? prev : { status: 'idle', updates: [] }));
      return;
    }
    if (offline) {
      liveSeqRef.current += 1;
      setLiveCheck({ status: 'offline', updates: [] });
      return;
    }
    const seq = ++liveSeqRef.current;
    setLiveCheck({ status: 'checking', updates: [] });
    const ymd = leaveAt?.ymd ?? melbourneTime().ymd;
    void fetchLive(originRef.current[1], originRef.current[0], ymd, 16).then((res) => {
      if (seq !== liveSeqRef.current) return;
      if (res.status === 'live') {
        setLiveCheck({ status: 'live', updates: applyLive(transitPlan, res.departures), source: res.source });
      } else {
        setLiveCheck({ status: res.status, updates: [], message: res.message });
      }
    });
  }, [activity, transitPlan, destination, offline, leaveAt]);

  const removeStop = useCallback((index: number) => {
    if (!destination) return;
    const next = viaStopsRef.current.filter((_, i) => i !== index);
    viaStopsRef.current = next;
    setViaStops(next);
    setStopsAccepted(false);
    setAlertOpen(false);
    alertedKeyRef.current = null;
    setRouteResult(null);
    void plan(destination, avoidBack, activity, next);
  }, [destination, avoidBack, activity, plan]);

  const startAddStop = useCallback(() => {
    if (!destination || viaStopsRef.current.length >= MAX_ROUTE_STOPS) return;
    setAddingStop(true);
    setStopNotice(null);
    setSavingChip(null);
    setQuery('');
    setFocused(true);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, [destination]);

  const closePlan = useCallback(() => {
    stopNavigation();
    // Drop the invite payload from the address bar so a reload starts fresh.
    if (window.location.hash.startsWith('#drive=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    planSeqRef.current += 1;
    pickerReturnRef.current = null;
    planScrollRef.current = null;
    setPanel('none');
    setDestination(null);
    setPlanSearch(null);
    setRouteResult(null);
    setRouteError(null);
    setTransitPlan(null);
    leaveAtRef.current = null;
    setLeaveAt(null);
    arriveByRef.current = false;
    setArriveBy(false);
    setPlanning(false);
    setStopsAccepted(false);
    setAlertOpen(false);
    setInvited(false);
    setActivity(ptModeRef.current ? 'pt' : 'car');
    setAvoidBack(false);
    setPreferMain(false);
    preferMainRef.current = false;
    alertedKeyRef.current = null;
    viaStopsRef.current = [];
    setViaStops([]);
    setPendingPin(null);
    setAddingStop(false);
    setStopNotice(null);
    setFocused(false);
    setQuery('');
    setSavingChip(null);
    setPickingStart(false);
    // A chosen start belongs to that drive; the next drive starts from My location again.
    setStartPlace(null);
    leaveGroup();
    // Closing the plan puts keyboard focus on the map, so the keyboard keeps working
    // without opening the search panel or the phone keyboard.
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      mapEl.current?.focus({ preventScroll: true });
    });
  }, [leaveGroup, stopNavigation]);

  // An invite link opens the same drive for whoever has the link. It also applies
  // when the link is pasted into a tab that already has Koro Maps open. A link with a
  // room code also joins the live group drive as a member.
  useEffect(() => {
    const applyInvite = () => {
      const invite = readInviteFromHash(window.location.hash);
      if (!invite) {
        // Back from a pasted invite link: the address no longer holds the invite, so
        // close that drive and leave its group instead of staying in the room.
        if (invitedRef.current) closePlan();
        return;
      }
      // A pasted invite link opens a new drive: drop the stop picker, its chosen point
      // and any group popups from the old drive, and end any live guidance.
      leaveGroup();
      stopNavigation();
      const dest: Destination = {
        id: `invite-${invite.lng},${invite.lat}`,
        name: invite.name,
        kind: invite.kind,
        lng: invite.lng,
        lat: invite.lat,
        klass: invite.klass ?? (invite.kind === 'town' ? 'town' : invite.kind === 'trail' ? 'trail' : invite.kind === 'address' ? activeRegion.stateLabel : invite.kind === 'poi' ? 'Shop' : 'local'),
        distance: metresBetween(originRef.current, [invite.lng, invite.lat]),
      };
      const invitedActivity = invite.activity ?? 'car';
      const invitedStops: Destination[] = (invite.stops ?? []).map((s, i) => ({
        id: `invite-stop-${i}-${s.lng},${s.lat}`,
        name: s.name,
        kind: s.kind,
        lng: s.lng,
        lat: s.lat,
        klass: s.klass ?? (s.kind === 'town' ? 'town' : s.kind === 'trail' ? 'trail' : s.kind === 'address' ? activeRegion.stateLabel : s.kind === 'poi' ? 'Shop' : 'local'),
        distance: metresBetween(originRef.current, [s.lng, s.lat]),
      }));
      viaStopsRef.current = invitedStops;
      setViaStops(invitedStops);
      setAddingStop(false);
      setStopNotice(null);
      setFocused(false);
      setQuery('');
      setSavingChip(null);
      setAvoidBack(invite.avoidFreeways);
      setPreferMain(false);
      preferMainRef.current = false;
      setActivity(invitedActivity);
      setInvited(true);
      setDestination(dest);
      setPlanSearch(null);
      setRouteResult(null);
      setStopsAccepted(false);
      setAlertOpen(false);
      setTransitPlan(null);
      leaveAtRef.current = null;
      setLeaveAt(null);
      arriveByRef.current = false;
      setArriveBy(false);
      alertedKeyRef.current = null;
      setGroupAlerts([]);
      seenResultsRef.current = new Set();
      seededRoomRef.current = null;
      if (invite.room) {
        // The host's own browser keeps the host badge when it reopens its link; friends are members.
        setGroupRole(isHostedRoom(invite.room) ? 'host' : 'member');
        setGroupRoom(invite.room);
        // Keep the name this browser had; the fallback is saved too so a reload keeps it.
        setMyName(accountRef.current?.name ?? rememberedName('Guest'));
      } else {
        setGroupRoom(null);
      }
      setPanel('drive');
      void plan(dest, invite.avoidFreeways, invitedActivity, invitedStops);
    };
    applyInvite();
    window.addEventListener('hashchange', applyInvite);
    return () => window.removeEventListener('hashchange', applyInvite);
  }, [plan, leaveGroup, closePlan, stopNavigation]);

  // An SOS link (`#sos=K1.…`) opens the safety sheet on the received SOS. It also works
  // when the link is pasted into a tab that already has Koro Maps open. The code is
  // removed from the address bar so a reload does not reopen it.
  useEffect(() => {
    const applySosLink = () => {
      if (!window.location.hash.startsWith('#sos=')) return;
      const found = decodeSos(window.location.hash);
      if (!found) return;
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      setReceivedSos(found);
      setSafetyReturn('auto');
      setPanel('safety');
    };
    applySosLink();
    window.addEventListener('hashchange', applySosLink);
    return () => window.removeEventListener('hashchange', applySosLink);
  }, []);

  // ---- account and theme ------------------------------------------------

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
    if (offline) {
      authCheckedRef.current = true;
      setAuthChecked(true);
      return;
    }
    let alive = true;
    const epoch = accountEpochRef.current;
    setAuthChecked(false);
    authCheckedRef.current = false;
    fetchAuthConfig().then((c) => { if (alive) setAuthConfig(c); });
    fetchMe()
      .then((u) => {
        // A slow session check must not replace an account signed in meanwhile.
        if (alive && u && accountEpochRef.current === epoch) applyAccount(u);
      })
      .finally(() => {
        if (!alive) return;
        authCheckedRef.current = true;
        setAuthChecked(true);
      });
    return () => { alive = false; };
  }, [offline, applyAccount]);

  // Refresh the auth config each time the Account sheet opens, so a relay that came back
  // after a failed check clears the "Can't reach the account relay" warning without a reload.
  useEffect(() => {
    if (panel !== 'account' || offline) return;
    let alive = true;
    fetchAuthConfig().then((c) => { if (alive) setAuthConfig(c); });
    return () => { alive = false; };
  }, [panel, offline]);

  // Signing in (or coming back online) pulls the account's garage, Home and Work.
  useEffect(() => {
    if (offline || !account) return;
    void syncNow();
  }, [offline, account?.id, syncNow]);

  // Back from a Google/Facebook sign-in: the relay returns ?michi_auth=ok or an error code.
  useEffect(() => {
    const ret = takeAuthReturn(window.location.href);
    if (ret.result === null) return;
    setPanel('account');
    if (ret.result === 'ok') {
      let alive = true;
      const epoch = accountEpochRef.current;
      void fetchMe().then((u) => {
        if (!alive || !u) return;
        const current = accountRef.current;
        if (current && current.id !== u.id) return;
        if (!current && accountEpochRef.current !== epoch) return;
        applyAccount(u);
        shareAccountChange(u);
        setAccountNotice(`Signed in as ${u.name}.`);
      });
      return () => { alive = false; };
    }
    setAccountNotice(AUTH_ERRORS[ret.error ?? ''] ?? AUTH_ERRORS.oauth_failed);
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
    const fresh = takeNewResults(snapshot.requests, clientId, seenResultsRef.current);
    if (fresh.length > 0) {
      // Add every new result to the queue: two results never overwrite each other.
      setGroupAlerts((prev) => [...prev, ...fresh.map((r) => ({ kind: r.status, request: r }))]);
    }
  }, [group.state, clientId]);

  const dismissGroupAlert = useCallback(() => {
    setGroupAlerts((prev) => prev.slice(1));
  }, []);

  // ---- fuel prices and car catalogue, loaded on first use ---------------

  const ensureFuel = useCallback(async (): Promise<FuelFile> => {
    if (fuelRef.current) return fuelRef.current;
    if (!fuelPromiseRef.current) {
      fuelPromiseRef.current = fetch(appUrl('/fixtures/fuel-prices.json'))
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
      vehiclesPromiseRef.current = fetch(appUrl('/fixtures/vehicles.json'))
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
    () => (syncPending ? null : (garage.cars.find((c) => c.id === garage.activeId) ?? null)),
    [garage, syncPending],
  );

  const updateGarage = useCallback((next: Garage) => {
    if (syncLockedNow()) return;
    // A different car, or a new fuel figure, fuel type or tank for the active car, is a
    // different fuel plan: ask again before showing stops.
    const prevActive = garage.cars.find((c) => c.id === garage.activeId) ?? null;
    const nextActive = next.cars.find((c) => c.id === next.activeId) ?? null;
    const fuelPlanChanged = next.activeId !== garage.activeId
      || prevActive?.fuel !== nextActive?.fuel
      || prevActive?.l100 !== nextActive?.l100
      || prevActive?.tankL !== nextActive?.tankL
      || prevActive?.load !== nextActive?.load
      || prevActive?.minOctane !== nextActive?.minOctane
      || prevActive?.premiumDiesel !== nextActive?.premiumDiesel
      || JSON.stringify(prevActive?.brands ?? []) !== JSON.stringify(nextActive?.brands ?? []);
    if (fuelPlanChanged) {
      setStopsAccepted(false);
      setAlertOpen(false);
      alertedKeyRef.current = null;
    }
    setGarage(next);
    saveGarage(next);
    void pushSyncSection('garage', next);
  }, [garage, pushSyncSection, syncLockedNow]);

  // Other tabs share Home, Work, the garage, the theme, the group name and the account
  // through localStorage. Follow their changes so an older tab does not overwrite a newer
  // save with stale data, a rename shows in every tab in the drive, and a sign-in,
  // sign-out or account rename in one tab shows in the others.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== window.localStorage) return;
      if (e.key === NAME_KEY || e.key === null) {
        const saved = loadName();
        if (saved) setMyName((prev) => (prev === saved ? prev : saved));
      }
      if (e.key === SAVED_PLACES_KEY || e.key === null) setSavedPlaces(loadPlaces());
      if (e.key === GARAGE_KEY || e.key === null) {
        const next = loadGarage();
        if (next.activeId !== garageActiveRef.current) {
          setStopsAccepted(false);
          setAlertOpen(false);
          alertedKeyRef.current = null;
        }
        setGarage(next);
      }
      if (e.key === THEME_KEY || e.key === null) setThemePref(loadThemePref());
      if (e.key === ACCOUNT_SYNC_KEY) {
        const next = readSharedAccount(e.newValue);
        if (next !== undefined) applyAccount(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyAccount]);

  const fuelPlan = useMemo<FuelPlan | null>(() => {
    if (!routeResult || !activeCar || !fuelFile || activity !== 'car') return null;
    const stationHours = pois && activeRegion.hasFuelPrices ? matchStationHours(pois, fuelFile.stations) : null;
    const noPriceList = activeRegion.hasFuelPrices
      ? null
      : `Fuel prices in Koro Maps cover Victoria only, so fuel stops cannot be planned for drives in ${activeRegion.stateLabel}.`;
    return planFuel(routeResult, activeCar, fuelFile.stations, fuelFile.fuelTypes, 2000, {
      departMs: Date.now(),
      stationHours: stationHours ?? new Map<string, string>(),
    }, noPriceList);
  }, [routeResult, activeCar, fuelFile, activity, pois]);

  // A drive with a car needs the shop list too: it carries the opening hours of
  // petrol stations, so fuel stops can skip a station that is closed on arrival.
  useEffect(() => {
    if (pois || !routeResult || !activeCar || !fuelFile || activity !== 'car') return;
    let alive = true;
    loadPoiIndex()
      .then((idx) => { if (alive) setPois(idx); })
      .catch(() => { /* no shop list: fuel stops still work, hours stay unknown */ });
    return () => { alive = false; };
  }, [pois, routeResult, activeCar, fuelFile, activity]);

  // The popup appears whenever one tank cannot cover the drive: with stops to offer,
  // or with the reason no stop could be planned. It waits while another sheet or the
  // stop picker covers the plan (for example the Garage opened from the fuel card), so a
  // car added or changed there never puts the popup over that sheet; closing it back to
  // the plan asks then. The key counts as answered while it is null, so the same car and
  // plan still stay closed after a "Not now".
  const alertKey = panel === 'drive' && !picking && activity === 'car' && destination && routeResult && activeCar && fuelPlan && fuelPlan.needsStop
    && (fuelPlan.stops.length > 0 || fuelPlan.failure)
    ? `${destination.id}|${destination.lng},${destination.lat}|${avoidBack ? 'b' : preferMain ? 'm' : 'f'}|${activeCar.id}|${activeCar.tankL}|${activeCar.load ?? ''}|${activeCar.minOctane ?? ''}|${activeCar.premiumDiesel ? 'p' : ''}|${(activeCar.brands ?? []).join(',')}`
    : null;

  useEffect(() => {
    const next = fuelAlertToOpen(alertedKeyRef.current, alertKey);
    alertedKeyRef.current = next.alertedKey;
    if (next.open) setAlertOpen(true);
    else if (!alertKey) setAlertOpen(false);
  }, [alertKey]);

  const showStopsOnMap = Boolean(stopsAccepted && fuelPlan && !fuelPlan.failure && fuelPlan.stops.length > 0);
  /**
   * The next planned fuel stop still ahead during guidance, when the driver accepted the
   * stop plan: named in the guidance bar, and in the banner when the car is close to it.
   */
  const navFuel = navActive && !(navSnap?.arrived ?? false) && showStopsOnMap && fuelPlan
    ? nextFuelStopAhead(fuelPlan.stops, navSnap?.alongM ?? 0)
    : null;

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
          byName: requesterName(r, group.members),
          alongM: snap?.alongM ?? 0,
          lng: snap?.point[0] ?? r.lng,
          lat: snap?.point[1] ?? r.lat,
        };
      })
      .sort((a, b) => a.alongM - b.alongM);
  }, [group.requests, group.members, routeResult]);

  /** Group drive members and friends with a live or last known position. */
  const friendPins = useMemo(
    () => [
      ...group.members
        .filter((m) => m.id !== clientId && m.lng != null && m.lat != null)
        .map((m) => ({ id: `g-${m.id}`, name: m.name, lng: m.lng as number, lat: m.lat as number })),
      ...friends.pins.map((p) => ({ id: p.id, name: p.name, lng: p.lng, lat: p.lat, detail: p.detail, sos: p.sos, cached: p.cached })),
    ],
    [group.members, clientId, friends.pins],
  );

  /** Where the new stop would land on the route while picking. */
  const pickSnap = useMemo(
    () => (picking && pickPoint && routeResult ? alongRoute(routeResult.coordinates, pickPoint) : null),
    [picking, pickPoint, routeResult],
  );

  /** Boarding and alighting stops of the planned public transport rides, drawn as numbered pins. */
  const transitStops = useMemo(() => {
    if (activity !== 'pt' || !transitPlan) return [];
    const out: { id: string; lng: number; lat: number }[] = [];
    for (const leg of transitPlan.legs) {
      if (leg.kind !== 'ride') continue;
      out.push({ id: `board-${leg.board.id}-${leg.departMin}`, lng: leg.board.lng, lat: leg.board.lat });
      out.push({ id: `alight-${leg.alight.id}-${leg.arriveMin}`, lng: leg.alight.lng, lat: leg.alight.lat });
    }
    return out;
  }, [activity, transitPlan]);

  const waypointPins = useMemo(
    () => viaStops.map((s, i) => ({ id: `via-${i}-${s.id}`, lng: s.lng, lat: s.lat })),
    [viaStops],
  );

  const trackLine = useMemo<LngLat[] | null>(() => {
    const active = tracker.state.active;
    if (active && active.points.length > 1) return active.points.map((p) => [p.lng, p.lat]);
    if (viewTrackId) {
      const saved = tracker.state.tracks.find((t) => t.id === viewTrackId);
      if (saved && saved.points.length > 1) return saved.points.map((p) => [p.lng, p.lat]);
    }
    return null;
  }, [tracker.state.active, tracker.state.tracks, viewTrackId]);

  // 4WD track check and elevation profile for the planned route.
  const trackCheck = useMemo(() => {
    if (!routeResult || !tracksData || activity !== 'car') return null;
    return assessRouteTracks(tracksData.index, routeResult.coordinates, routeResult.roadClassSpans);
  }, [routeResult, tracksData, activity]);
  const trackWarningList = useMemo(() => (trackCheck ? trackWarnings(trackCheck) : []), [trackCheck]);
  const routeElev = useMemo(() => {
    if (!routeResult || !elevationGrid || activity === 'pt') return null;
    return routeElevation(elevationGrid, routeResult.coordinates);
  }, [routeResult, elevationGrid, activity]);

  const overlay = useMemo<MapOverlay>(() => {
    if (!routeResult && !destination && !trackLine && !myLoc && !startPlace && friendPins.length === 0 && !pendingPin) return NO_OVERLAY;
    return {
      route: routeResult ? routeResult.coordinates : null,
      waypoints: waypointPins,
      destination: destination ? [destination.lng, destination.lat] : null,
      pendingPin: pendingPin ? [pendingPin.lng, pendingPin.lat] : null,
      stops: activity === 'pt'
        ? transitStops
        : showStopsOnMap && fuelPlan
          ? fuelPlan.stops.map((s, i) => ({ id: `stop-${i}-${s.station.id}`, lng: s.station.lng, lat: s.station.lat }))
          : [],
      bottomPad: picking ? 150 : sheetH,
      topPad: topH,
      friends: friendPins,
      groupStops: groupStops.map((s) => ({ id: s.id, type: s.type, lng: s.lng, lat: s.lat })),
      draft: pickSnap ? pickSnap.point : null,
      follow: navActive && driver ? { lng: driver.lng, lat: driver.lat, heading: driver.heading, zoom: 16.2 } : null,
      track: trackLine,
      // The Tracks sheet covers the map, so the shown track is fitted when that sheet closes.
      trackView: !tracker.state.active && panel !== 'tracks' ? viewTrackId : null,
      me: myLoc,
      meAccuracy: myAcc,
      origin: startPlace || (!myLoc && destination) ? origin : null,
    };
  }, [routeResult, destination, pendingPin, waypointPins, showStopsOnMap, fuelPlan, sheetH, topH, picking, friendPins, groupStops, pickSnap, activity, transitStops, navActive, driver, trackLine, tracker.state.active, viewTrackId, panel, myLoc, myAcc, startPlace, origin]);

  /**
   * A tap on the map. While picking a group stop it moves that stop; during guidance it
   * does nothing; while choosing a start point it sets the start. Otherwise a tap on a
   * shown place name (a town, park, lake and so on, not a road) opens the drive sheet and
   * plans a route to that place at once. A tap on an unnamed spot only drops a pin there
   * (named after the closest map name: within 1.5 km the name itself, within 25 km "Near
   * <name>", else "Pinned location"); a double click or double tap on that spot plans a
   * route to the pin.
   */
  const onMapClick = useCallback((lngLat: LngLat, at?: { x: number; y: number }) => {
    if (picking) { setPickPoint(lngLat); return; }
    if (navActive) return;
    if (pickingStart) { applyStart(pinDestination(mapLabels, lngLat)); return; }
    // The shown place name under the tap, if any. Its on-screen box is exact even while
    // the map is moving; road names are left out and count as unnamed ground.
    let place: Destination | null = null;
    const layer = labelsElRef.current;
    if (at && layer) {
      for (const el of Array.from(layer.querySelectorAll<HTMLElement>('.street-label'))) {
        const r = el.getBoundingClientRect();
        if (at.x < r.left - 4 || at.x > r.right + 4 || at.y < r.top - 4 || at.y > r.bottom + 4) continue;
        const label = shownLabelsRef.current.find((l) => String(l.id) === el.dataset.labelId);
        place = label ? placeDestination(label) : null;
        if (place) break;
      }
    }
    if (place) {
      lastMapTapRef.current = null;
      setPendingPin(null);
      if (panel === 'drive' && destinationRef.current?.id === place.id) return;
      chooseDestination({ ...place, distance: metresBetween(originRef.current, [place.lng, place.lat]) });
      return;
    }
    const now = Date.now();
    const last = lastMapTapRef.current;
    const double = !!at && !!last && now - last.t <= 450 && Math.hypot(at.x - last.x, at.y - last.y) <= 24;
    lastMapTapRef.current = double || !at ? null : { t: now, x: at.x, y: at.y };
    if (double) {
      const pin = pendingPinRef.current ?? pinDestination(mapLabels, lngLat);
      setPendingPin(null);
      if (panel === 'drive' && destinationRef.current?.id === pin.id) return;
      chooseDestination({ ...pin, distance: metresBetween(originRef.current, [pin.lng, pin.lat]) });
      return;
    }
    // One click on an unnamed spot drops a pin and waits for a second click: no route yet.
    setPendingPin(pinDestination(mapLabels, lngLat));
  }, [picking, navActive, mapLabels, pickingStart, applyStart, chooseDestination, panel]);

  // Measure the top controls so map names stay in the clear map area below them.
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const measure = () => setTopH(Math.ceil(el.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A closed drive sheet no longer pads anything. The measured height is the room the route
  // fit and the map names keep clear for the sheet, so it goes back to zero when the plan
  // closes; otherwise the map names kept the old bottom strip (and vanished) and the map
  // stayed shifted below the route.
  useEffect(() => {
    if (panel !== 'drive') setSheetH(0);
  }, [panel]);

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
    labels, stops: stopLabels, waypoints: waypointLabels, friends: friendLabels, groupStops: groupStopPins, draftPin, me, startPin, destPin,
    pendingPin: pendingScreenPin,
    loaded, panned, bearing, scale, recentre, locateMe, resetNorth, zoomIn, zoomOut, mapRef,
  } = useMap(mapEl, features, overlay, onMapClick, mapTheme, mapLabels, labelsElRef);
  shownLabelsRef.current = labels;

  // Pre-warm the state-wide road and trail graphs in a background worker once the map
  // is up. The 12 MB gzip road file and both graph builds then happen off the main
  // thread, so the first long route does not freeze the page while it waits. Routes
  // started before the delay trigger the same worker early; failures fall back to the
  // main-thread builders above.
  useEffect(() => {
    if (!loaded || offline || typeof Worker === 'undefined') return;
    const client = new GraphWorkerClient({
      cbdUrl: appUrl('/fixtures/melbourne.geojson'),
      highwaysGzUrl: appUrl('/fixtures/victoria-highways.geojson.gz'),
      highwaysUrl: appUrl('/fixtures/victoria-highways.geojson'),
      trailsUrl: appUrl('/fixtures/victoria-trails.json'),
    }, {
      onHighways: (major) => setHighways(major),
    });
    prewarmRef.current = client;
    const timer = window.setTimeout(() => client.start(), 1200);
    return () => {
      window.clearTimeout(timer);
      client.dispose();
      if (prewarmRef.current === client) prewarmRef.current = null;
    };
  }, [loaded, offline]);

  // Long-distance roads from the road fixture: only the motorway and primary classes are
  // drawn, because the PMTiles basemap already draws every road class at every zoom.
  useEffect(() => {
    if (!highways || !loaded || !mapRef.current) return;
    const major = highways.filter((f) => f.properties?.class === 'primary' || f.properties?.class === 'motorway');
    showHighways(mapRef.current, major, mapTheme);
  }, [highways, loaded, mapRef, mapTheme]);

  // Trails appear once the trail fixture has been fetched for a ride or walk.
  useEffect(() => {
    if (!trailLines || !loaded || !mapRef.current) return;
    showTrails(mapRef.current, trailLines, mapTheme);
  }, [trailLines, loaded, mapRef, mapTheme]);

  // ---- terrain and 4WD track layers --------------------------------------

  // 4WD tracks load once after the map is up; the fixture is cached for offline use.
  // The effect must not depend on tracksStatus: setting it to 'loading' would clean
  // up this run (alive = false) and drop the result when the fetch finishes.
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    setTracksStatus('loading');
    loadTracks4wd()
      .then((data) => { if (alive) { setTracksData(data); setTracksStatus('ready'); } })
      .catch(() => { if (alive) setTracksStatus('error'); });
    return () => { alive = false; };
  }, [loaded, tracksAttempt]);

  // Contours, hillshade and the elevation grid load together once after the map is up.
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    setTerrainStatus('loading');
    Promise.all([loadContours(), loadElevationGrid()])
      .then(([c, g]) => { if (alive) { setContours(c); elevationGridRef.current = g; setElevationGrid(g); setTerrainStatus('ready'); } })
      .catch(() => { if (alive) setTerrainStatus('error'); });
    return () => { alive = false; };
  }, [loaded, terrainAttempt]);

  useEffect(() => {
    if (!tracksData || !loaded || !mapRef.current) return;
    showTracks4wd(mapRef.current, tracksData.lines, tracksData.gates, mapTheme);
  }, [tracksData, loaded, mapRef, mapTheme]);

  useEffect(() => {
    if (!loaded || !mapRef.current) return;
    showTerrain(mapRef.current, contours ? contours.lines : null, mapTheme, HILLSHADE);
  }, [contours, loaded, mapRef, mapTheme]);

  // Switches from the layers panel: hide or show each group in place.
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    setLayerGroupVisible(map, TRACKS4WD_LAYER_IDS, layerPrefs.tracks4wd);
    setLayerGroupVisible(map, CONTOUR_LAYER_IDS, layerPrefs.contours);
    setLayerGroupVisible(map, [HILLSHADE_LAYER_ID], layerPrefs.hillshade);
  }, [layerPrefs, tracksData, contours, loaded, mapRef]);

  // The whole-state PMTiles basemap (water, bays, parks, urban areas, rivers, roads at every
  // zoom) is added as soon as the map is up. The 14 MB archive is fetched whole, cached by
  // the browser and the service worker, and read from memory by the tile protocol.
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    let alive = true;
    setBasemapState('loading');
    const url = appUrl('/fixtures/victoria-basemap.pmtiles');
    showBasemap(map, mapTheme);
    loadBasemap(url)
      .then(() => { if (alive) setBasemapState('ready'); })
      .catch(() => { if (alive) setBasemapState('error'); });
    return () => { alive = false; };
    // mapTheme is read only for the first paint; later theme changes repaint the layers in useMap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, mapRef]);

  const changeLayers = useCallback((next: LayerPrefs) => {
    setLayerPrefs(next);
    saveLayerPrefs(next);
  }, []);

  const openLayers = useCallback(() => {
    const centre = mapRef.current ? mapRef.current.getCenter() : null;
    setCentreEle(centreElevation(elevationGrid, centre));
    rememberSheetOpener();
    setPanel('layers');
  }, [elevationGrid, mapRef, rememberSheetOpener]);

  // ---- search ------------------------------------------------------------

  const results = useMemo(
    () => rankDestinations(streets, towns, query, origin, 7, trailHeads, addresses, pois),
    [streets, towns, query, trailHeads, addresses, pois, origin],
  );
  const searching = focused && query.trim().length >= 2;
  // Clicking "Where to?" with an empty box opens a small panel with Lucky Dip.
  const quickOpen = focused && query.trim() === '' && !pickingStart && !addingStop && !savingChip && !navActive && !picking;

  const clearSearch = useCallback(() => {
    setFocused(false);
    setQuery('');
    setAddingStop(false);
    setStopNotice(null);
    setSavingChip(null);
    setPickingStart(false);
    searchInputRef.current?.blur();
    // Blurring puts keyboard focus on the page body. When the drive plan stays open under
    // the closed search (Cancel, or Escape in "Back to results" / "Add stop"), put focus
    // back on the plan's close button so Escape still closes the plan. With no plan open,
    // focus the map, as closing the plan does, so the keyboard keeps working.
    requestAnimationFrame(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const planClose = document.querySelector<HTMLElement>('section.sheet[aria-label="Drive plan"] .sheet__close');
      if (planClose) {
        planClose.focus();
        return;
      }
      mapEl.current?.focus({ preventScroll: true });
    });
  }, []);

  /** Goes back to the search results the open plan came from. The plan itself stays as it is,
   * so Cancel in the results brings the same plan back. */
  const backToResults = useCallback(() => {
    if (planSearch == null) return;
    setAddingStop(false);
    setStopNotice(null);
    setSavingChip(null);
    setPickingStart(false);
    setQuery(planSearch);
    setFocused(true);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }, [planSearch]);

  /** Where the blue dot should sit vertically after locate: the middle of the map area
   * that the chips, hint cards and bottom controls do not cover. */
  const locateOffset = useCallback(() => {
    const h = mapEl.current?.clientHeight ?? window.innerHeight;
    const topEl = document.querySelector('.top');
    const bottomEl = document.querySelector('.bottom');
    const clearTop = topEl ? topEl.getBoundingClientRect().bottom + 8 : 0;
    const clearBottom = bottomEl ? bottomEl.getBoundingClientRect().top - 8 : h;
    if (clearBottom - clearTop < 40) return 0;
    return Math.round((clearTop + clearBottom) / 2 - h / 2);
  }, [mapEl]);

  const openGarage = useCallback(() => {
    if (vehiclesFailed) setVehiclesFailed(false);
    rememberSheetOpener();
    setPanel('garage');
  }, [vehiclesFailed, rememberSheetOpener]);

  const leaveGarage = useCallback(() => {
    setPanel(destination ? 'drive' : 'none');
  }, [destination]);

  // Safety (SOS and the field guide) is reachable from the map chips, the drive plan
  // footer and the guidance banner. Closing it returns to where it was opened from.
  const openSafety = useCallback((back: 'auto' | 'drive' | 'none') => {
    // Remember what had keyboard focus so closing Safety puts focus back on it.
    safetyOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setReceivedSos(null);
    setSafetyReturn(back);
    setPanel('safety');
  }, []);

  // ---- group drive actions -----------------------------------------------

  const openInvite = useCallback(() => {
    if (offline) return;
    if (!groupRoom) {
      // The first share starts the live group drive: the room code goes into the link
      // and the host joins it straight away.
      const room = makeRoomId();
      rememberHostedRoom(room);
      setGroupRoom(room);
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
    const user = accountRef.current;
    if (user) {
      const epoch = accountEpochRef.current;
      void renameAccount(clean).then((res) => {
        // A slow rename reply must not rename a different account in this tab.
        if (!res.ok || accountEpochRef.current !== epoch || accountRef.current?.id !== user.id) return;
        applyAccount(res.data.user);
        shareAccountChange(res.data.user);
      });
    }
  }, [applyAccount]);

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
    const sent = await group.requestStop({ type: pickType, lng: pickSnap.point[0], lat: pickSnap.point[1] });
    setPickSending(false);
    if (!sent.ok) {
      setPickError(requestRefusedText(sent.error));
      return;
    }
    setPicking(false);
    setPickPoint(null);
    setPanel('group');
  }, [pickSnap, pickSending, pickType, group]);

  // The stop picker replaces the search bar and sheets: focus its Cancel button and let Escape leave it.
  useEffect(() => {
    if (!picking) return;
    const frame = requestAnimationFrame(() => pickCancelRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // A result popup can sit over the picker; Escape closes the popup only, so the chosen point stays.
      if (groupAlertOpenRef.current) return;
      e.preventDefault();
      cancelPick();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
    };
  }, [picking, cancelPick]);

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
        ...(viaStops.length > 0
          ? { stops: viaStops.map((s) => ({ name: s.name, kind: s.kind, lng: s.lng, lat: s.lat, ...(s.klass ? { klass: s.klass } : {}) })) }
          : {}),
      })
    : '';

  const priceNote = fuelFile
    ? activeRegion.hasFuelPrices
      ? `Fuel prices: ${fuelFile.attribution}. Updated ${fuelFile.prices_updated}; about 24 hours behind the pump.${offline ? ' From the copy saved on this device.' : ''}`
      : fuelPlan && fuelPlan.needsStop
        // The one-tank warning already gives the reason; skip the second copy.
        ? null
        : 'Fuel prices in Koro Maps cover Victoria only, so this drive shows fuel use with no prices or fuel stops.'
    : null;

  const sheetOpen = panel !== 'none';
  // A drive whose destination is outside the active region's roads cannot be planned here,
  // for example when a friend in another state opens an invite link: offer the region of
  // the destination instead.
  const destRegion = destination && !insideRoadCoverage(destination) ? otherRegionFor(destination.lng, destination.lat) : null;
  /** Friends whose SOS is active right now (they see me only if I am their emergency contact). */
  const sosFriends = (friends.view?.friends ?? []).filter((f) => f.sos);

  // An SOS can start or end inside the Safety sheet; re-read it when the sheet closes and when
  // the app comes back to the screen, so the map banner never offers a finished SOS.
  useEffect(() => {
    if (sheetOpen) return;
    const refresh = () => setStoredSos(readActiveSos());
    refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [sheetOpen]);
  const driveSheetVisible = panel === 'drive' && !picking;

  // Saves the plan body scroll before a sheet opened from the plan covers it, so closing
  // that sheet puts the plan back where the driver left it.
  const leavePlan = useCallback((go: () => void) => {
    const body = driveSheetRef.current?.querySelector<HTMLElement>('.sheet__body');
    planScrollRef.current = body && destination ? { id: destination.id, top: body.scrollTop } : null;
    go();
  }, [destination]);

  // A sheet opened from a map button (Garage, Account, Layers, Tracks, Friends) puts
  // keyboard focus back on that button when it closes fully, so Tab, Enter and Escape keep
  // working. A sheet that closes back to the drive plan leaves focus to the plan's own
  // close button.
  useEffect(() => {
    if (!sheetOpenerRef.current && !safetyChainRef.current) return;
    if (panel === 'drive') {
      sheetOpenerRef.current = null;
      safetyChainRef.current = false;
      return;
    }
    if (panel !== 'none') return;
    const opener = sheetOpenerRef.current;
    const viaSafety = safetyChainRef.current;
    sheetOpenerRef.current = null;
    safetyChainRef.current = false;
    const connected = opener && opener.isConnected ? opener : null;
    if (!connected && !viaSafety) return;
    const frame = requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      if (connected) connected.focus();
      else if (viaSafety) safetyChipRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [panel]);

  // The pending pin's hint pill stays clear of the header (it moves below the pin near
  // the top of the map), inside the screen edges and clear of the overlays drawn over
  // the map (the map tools column, the Data pill, the bottom bar blocks). The pill's
  // width and the boxes of those overlays are measured once it is on screen.
  const pendingPinShown = pendingScreenPin !== null;
  const [hintFit, setHintFit] = useState<{ width: number; blocks: HintBlock[] }>({ width: 0, blocks: [] });
  useLayoutEffect(() => {
    if (!pendingPinShown) return;
    const width = document.querySelector<HTMLElement>('.pending-pin__hint')?.offsetWidth ?? 0;
    // An open sheet (the drive plan) covers the map below the pin too, and the floating
    // Start button sits over the map above it (z 25, above the pin's z 3).
    const blocks: HintBlock[] = ['.map-tools', '.data-status', '.bottom__left', '.bottom__actions', '.sos-resume--map', 'section.sheet', '.nav-start']
      .map((sel) => document.querySelector<HTMLElement>(sel))
      .filter((el): el is HTMLElement => !!el && el.getClientRects().length > 0)
      .map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
    if (hintFit.width !== width || JSON.stringify(hintFit.blocks) !== JSON.stringify(blocks)) setHintFit({ width, blocks });
    // `panel` is read so a sheet opening or closing while a pin is shown is measured again.
  }, [pendingPinShown, addingStop, topH, hintFit, panel]);
  const pendingHint = pendingScreenPin
    ? pendingHintPlacement(pendingScreenPin, {
      width: window.innerWidth, headerBottom: topH, pillWidth: hintFit.width || undefined, blocks: hintFit.blocks,
    })
    : null;

  // The loading and no-route drive sheet follows the same keyboard rules as the full one.
  // Stops are in the list because adding or removing one on the no-route sheet leaves that
  // sheet in place while the picked result or the removed button loses focus.
  useEffect(() => {
    if (!(driveSheetVisible && destination && !routeResult)) return;
    // Public transport mode keeps the departure picker on this sheet. When a new date or
    // time has no service the plan sheet swaps to this one; keep focus in the picker
    // instead of moving it to Close, or the next Enter closes the whole plan.
    if (activity === 'pt') {
      const picker = fallbackCloseRef.current?.closest('.sheet')?.querySelector<HTMLInputElement>('.leave-picker__input--time');
      if (picker) {
        picker.focus({ preventScroll: true });
        picker.setSelectionRange(picker.value.length, picker.value.length);
        return;
      }
    }
    fallbackCloseRef.current?.focus();
  }, [driveSheetVisible, destination, routeResult, viaStops, activity]);

  // Live guidance can stop before it starts (location refused, or this browser cannot share
  // it): the notice that says so replaces the pressed Start button, so move focus to its
  // Close button. Closing the notice puts focus back on the map.
  const navNoticeShown = Boolean(navNotice) && !navActive;
  const navNoticeRef = useRef<HTMLButtonElement>(null);
  const dismissNavNotice = useCallback(() => {
    setNavNotice(null);
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      mapEl.current?.focus({ preventScroll: true });
    });
  }, []);
  useEffect(() => {
    if (navNoticeShown) navNoticeRef.current?.focus();
  }, [navNoticeShown]);

  return (
    <main className="screen">
      <div ref={mapEl} className="map" role="region" aria-label="Map" tabIndex={-1} />

      {(state === 'ready' || state === 'empty' || state === 'offline') && loaded && me && (
        <div
          className="me"
          style={{ left: me.x, top: me.y }}
          role="img"
          aria-label={myAcc != null ? `Your position, within about ${formatDistance(myAcc)}` : 'Your position'}
          title={myAcc != null ? `Your position (accurate to about ${formatDistance(myAcc)})` : 'Your position'}
        >
          <span className="me__halo" style={{ left: -me.r, top: -me.r, width: me.r * 2, height: me.r * 2 }} />
          <span className="me__dot" />
        </div>
      )}

      <div ref={labelsElRef} className="street-labels" aria-hidden="true">
        {labels.map((l) => (
          <span key={l.id} data-label-id={l.id} className={`street-label street-label--${l.kind}`} style={{ transform: labelTransform(l) }}>
            {l.name}
          </span>
        ))}
      </div>

      <div className="stop-labels" aria-hidden="true">
        {stopLabels.map((s) => (
          <span key={s.id} className="stop-marker" style={{ left: s.x, top: s.y }}>{s.index}</span>
        ))}
      </div>

      <div className="waypoint-labels" aria-hidden="true">
        {waypointLabels.map((w) => (
          <span key={w.id} className="waypoint-marker" style={{ left: w.x, top: w.y }}>{w.index}</span>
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
          <div key={f.id} className={`friend-pin${f.sos ? ' friend-pin--sos' : ''}`} style={{ left: f.x, top: f.y }}>
            <span className={`friend-pin__dot avatar--${avatarIndex(f.id)}${f.sos ? ' friend-pin__dot--sos' : ''}`}>{initials(f.name)}</span>
            <span className="friend-pin__label">
              <span className="friend-pin__name">{f.name}</span>
              {f.detail && <span className={`friend-pin__meta${f.cached ? ' friend-pin__meta--cached' : ''}`}>{f.detail}</span>}
            </span>
          </div>
        ))}
      </div>

      {destPin && (
        <div className="dest-pin" style={{ left: destPin.x, top: destPin.y }} aria-hidden="true">
          <DestPinIcon size={38} />
        </div>
      )}

      {pendingScreenPin && pendingHint && (
        <div className="dest-pin pending-pin" style={{ left: pendingScreenPin.x, top: pendingScreenPin.y }} aria-hidden="true">
          <DestPinIcon size={38} />
          <span className={`pending-pin__hint${pendingHint.below ? ' pending-pin__hint--below' : ''}`} style={pendingHint.top !== undefined ? { left: pendingHint.left, top: pendingHint.top, bottom: 'auto' } : { left: pendingHint.left }}>
            <span className="pending-pin__hint-click">{addingStop ? 'Double-click to add this stop' : 'Double-click to go here'}</span>
            <span className="pending-pin__hint-tap">{addingStop ? 'Double-tap to add this stop' : 'Double-tap to go here'}</span>
          </span>
        </div>
      )}

      {startPin && (
        <div className="start-pin" style={{ left: startPin.x, top: startPin.y }} aria-hidden="true">
          <span className="start-pin__label">Start</span>
          <span className="start-pin__dot" />
        </div>
      )}

      <header ref={topRef} className="top">
        {picking ? (
          <div className="pickbar">
            <div className="pickbar__head">
              <span className="pickbar__title">Request a stop</span>
              <button ref={pickCancelRef} className="btn btn--ghost btn--sm" type="button" onClick={cancelPick}>Cancel</button>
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
                ref={searchInputRef}
                className="searchbar__input"
                type="search"
                inputMode="search"
                placeholder={pickingStart ? 'Search for a start point' : addingStop ? 'Add a stop' : savingChip === 'home' ? 'Search for your home' : savingChip === 'work' ? 'Search for your work' : 'Where to?'}
                aria-label={pickingStart ? 'Search for a start point' : addingStop ? 'Search for a stop to add' : 'Search for a destination'}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setStopNotice(null); }}
                onFocus={() => setFocused(true)}
                onKeyDown={(e) => {
                  // Escape also cancels "Add Home" / "Add Work" and the start picker, so a
                  // later search does not save its destination there or move the start.
                  // The box sits outside the sheets, so keep this Escape here: it closes
                  // only the search and an open plan or sheet stays on screen, as with
                  // Cancel. The next Escape then closes the plan or sheet.
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    clearSearch();
                  }
                }}
              />
              {query !== '' && !searching && (
                <button
                  className="searchbar__clear"
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    // Keep the current mode (start picker, stop adder, Add Home/Work) but empty the box.
                    setQuery('');
                    setStopNotice(null);
                    setFocused(true);
                    requestAnimationFrame(() => searchInputRef.current?.focus());
                  }}
                >
                  <CloseIcon size={18} />
                </button>
              )}
              <button
                className={`searchbar__account ${account ? `avatar--${avatarIndex(account.id)} searchbar__account--in` : ''}`}
                type="button"
                aria-label={account ? `Account: ${account.name}` : 'Account'}
                onClick={() => {
                  // Opening Account ends any search in progress: its results panel sits above
                  // sheets, so leaving it open would cover the Account form.
                  setQuery('');
                  setFocused(false);
                  setAddingStop(false);
                  setStopNotice(null);
                  setSavingChip(null);
                  setPickingStart(false);
                  setAccountNotice(null);
                  rememberSheetOpener();
                  setPanel('account');
                }}
              >
                {account ? initials(account.name) : <PersonIcon size={20} />}
              </button>
            </div>

            {navNotice && !navActive && (
              <div className="notice notice--warn" role="alert">
                <AlertIcon className="notice__icon" />
                <div><b>Live guidance needs your location</b><p>{navNotice}</p></div>
                <button ref={navNoticeRef} className="btn btn--secondary btn--sm" type="button" onClick={dismissNavNotice}>Close</button>
              </div>
            )}

            {!searching && !quickOpen && !sheetOpen && !navActive && query.trim() === '' && (
              <div className="chips-wrap">
                {syncPending ? (
                  syncLoadError ? (
                    <p className="chips-hint" role="alert">{syncLoadError}</p>
                  ) : (
                    <p className="chips-hint garage-wait" role="status">
                      <span className="spinner" aria-hidden="true" />
                      {account ? 'Loading Home and Work from your account…' : 'Checking your account…'}
                    </p>
                  )
                ) : (
                  <>
                    {/* Plain buttons, not list items: a button with role="listitem" stops being read as a button. */}
                    <div className="chips">
                      <div className="chips__scroll">
                      {savedPlaces.home ? (
                        <div className="saved-pair">
                          <button className="chip chip--saved" type="button" onClick={() => pickSavedPlace('home')}>
                            <HomeIcon /> Home
                          </button>
                          <button
                            className="saved-pair__remove"
                            type="button"
                            aria-label={`Remove Home (${savedPlaces.home.name})`}
                            title="Remove Home"
                            onClick={() => removeSavedPlace('home')}
                          >
                            <CloseIcon size={16} />
                          </button>
                        </div>
                      ) : (
                        <button ref={addHomeChipRef} className="chip chip--ghost" type="button" onClick={() => pickSavedPlace('home')}>
                          <PlusIcon /> Add Home
                        </button>
                      )}
                      {savedPlaces.work ? (
                        <div className="saved-pair">
                          <button className="chip chip--saved" type="button" onClick={() => pickSavedPlace('work')}>
                            <WorkIcon /> Work
                          </button>
                          <button
                            className="saved-pair__remove"
                            type="button"
                            aria-label={`Remove Work (${savedPlaces.work.name})`}
                            title="Remove Work"
                            onClick={() => removeSavedPlace('work')}
                          >
                            <CloseIcon size={16} />
                          </button>
                        </div>
                      ) : (
                        <button ref={addWorkChipRef} className="chip chip--ghost" type="button" onClick={() => pickSavedPlace('work')}>
                          <PlusIcon /> Add Work
                        </button>
                      )}
                      <button
                        className="chip chip--from"
                        type="button"
                        title="Choose where the route starts"
                        aria-label={`Choose where the route starts. Now: ${originLabel}`}
                        onClick={openStartPick}
                      >
                        <LocateIcon size={16} /> <span className="chip__text">From: {originLabel}</span>
                      </button>
                      <button
                        className={`chip chip--pt${ptMode ? ' chip--on' : ''}`}
                        type="button"
                        aria-pressed={ptMode}
                        onClick={() => changePtMode(!ptMode)}
                      >
                        <TransitIcon /> {ptMode ? 'Public transport on' : 'Public transport'}
                      </button>
                      </div>
                      <button
                        ref={safetyChipRef}
                        className="chip chip--safety"
                        type="button"
                        onClick={() => openSafety('auto')}
                      >
                        <AlertIcon /> Safety
                      </button>
                    </div>
                    {locError && !myLoc && (
                      <p className="chips-hint" role="status">
                        {locError === 'denied'
                          ? 'Location is blocked for this site. Allow location in your browser, then reload to start from where you are.'
                          : 'Your location is not known yet. Check that location is on in this device, then reload.'}
                      </p>
                    )}
                    {myLoc && myAcc != null && myAcc > 100 && (
                      <p className="chips-hint" role="status">
                        Your location is approximate: within about {formatDistance(myAcc)}. For a closer start, turn on Precise Location for your browser, or search for a place to start from.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {!searching && !sheetOpen && !navActive && storedSos && (
              <button className="sos-resume sos-resume--map" type="button" onClick={() => openSafety('auto')}>
                <span className="sos-live__dot" aria-hidden="true" />
                <span>Your {sosCategory(storedSos.category).label} SOS is still active. Open it.</span>
              </button>
            )}

            {!searching && !sheetOpen && !navActive && sosFriends.length > 0 && (
              <button className="sos-resume sos-resume--map" type="button" onClick={() => { rememberSheetOpener(); setPanel('friends'); }}>
                <span className="sos-live__dot" aria-hidden="true" />
                <span>
                  {sosFriends.map((f) => f.name).join(', ')} {sosFriends.length === 1 ? 'has' : 'have'} an SOS active. Open Friends.
                </span>
              </button>
            )}

            {state === 'denied' && !navActive && (
              <div className="notice" role="status">
                <AlertIcon className="notice__icon" />
                <div>
                  <b>Location is off</b>
                  <p>Koro Maps needs your location to start from where you are. Allow location for this site in your browser, then reload.</p>
                </div>
                <button className="btn btn--secondary btn--sm" type="button" onClick={() => window.location.reload()}>Reload</button>
              </div>
            )}

            {/* While a sheet is open the sheet itself carries the offline note, so the
                notice does not sit over the destination pin and the chosen route. During
                live guidance the header sits above the turn banner and would cover its SOS
                button, so the guidance bar says "Offline" instead. */}
            {offline && !sheetOpen && !navActive && (
              <div className="notice notice--warn" role="status">
                <HazardIcon className="notice__icon" />
                <div>
                  <b>Offline</b>
                  <p>Using the map saved on this device. Drives, rides, walks, the saved timetable and speed limits work. Group drives need the internet.</p>
                </div>
              </div>
            )}

            {destRegion && !navActive && (
              <div className="notice notice--warn" role="status">
                <HazardIcon className="notice__icon" />
                <div>
                  <b>This drive is in {REGIONS[destRegion].name}</b>
                  <p>Koro Maps is showing {activeRegion.name}. Switch the map to {REGIONS[destRegion].name}?</p>
                </div>
                <button
                  className="btn btn--primary btn--sm"
                  type="button"
                  onClick={() => { saveRegion(destRegion); window.location.reload(); }}
                >
                  Switch map
                </button>
              </div>
            )}

            {elsewhereRegion && !destRegion && !sheetOpen && !navActive && (
              <div className="notice notice--warn" role="status">
                <HazardIcon className="notice__icon" />
                <div>
                  <b>You are in {REGIONS[elsewhereRegion].name}</b>
                  <p>Koro Maps is showing {activeRegion.name}. Switch the map to {REGIONS[elsewhereRegion].name}?</p>
                </div>
                <button
                  className="btn btn--primary btn--sm"
                  type="button"
                  onClick={() => { saveRegion(elsewhereRegion); window.location.reload(); }}
                >
                  Switch map
                </button>
              </div>
            )}

            {state === 'loading' && !navActive && (
              <div className="notice notice--quiet" role="status">
                <span className="spinner" aria-hidden="true" />
                <div><b>Locating you</b><p>Search works now; the map is still loading.</p></div>
              </div>
            )}

            {updateReady && !updateHidden && (
              <div className="notice" role="status">
                <div><b>New version ready</b><p>Reload to finish the update. Nothing reloads by itself.</p></div>
                <div className="notice__actions">
                  <button className="btn btn--primary btn--sm" type="button" onClick={applyUpdate}>Reload</button>
                  <button className="btn btn--ghost btn--sm" type="button" onClick={() => setUpdateHidden(true)}>Not now</button>
                </div>
              </div>
            )}
          </>
        )}
      </header>

      {navActive && navSnap && (
        <section ref={navBannerRef} className="nav-banner" aria-label="Live guidance" tabIndex={-1}>
          <div className="nav-banner__row">
            <span className="nav-banner__glyph" aria-hidden="true">{turnGlyph(navSnap.arrived ? 'arrive' : navSnap.offRoute ? 'uturn' : navSnap.next?.kind ?? 'straight')}</span>
            <div className="nav-banner__text">
              <span className="nav-banner__dist">
                {navSnap.arrived
                  ? 'Arrived'
                  : navSnap.offRoute
                    ? `${formatDistance(navSnap.offRouteM)} off your route`
                    : navSnap.next
                      ? navSnap.next.kind === 'arrive'
                        ? `${formatDistance(navSnap.distanceToNextM ?? 0)} to go`
                        : formatDistance(navSnap.distanceToNextM ?? 0)
                      : ''}
              </span>
              <span className="nav-banner__instr">
                {navSnap.arrived
                  ? 'You have arrived at your destination.'
                  : navSnap.offRoute
                    ? 'Return to your route.'
                    : navSnap.next?.instruction ?? ''}
              </span>
            </div>
            <button
              className="nav-banner__sos"
              type="button"
              onClick={() => openSafety('none')}
              aria-label="Open Safety and SOS"
              title="Safety and SOS"
            >
              <AlertIcon size={22} />
            </button>
          </div>
          {!navSnap.arrived && !navSnap.offRoute && navSnap.nextLanes && <LaneStrip lanes={navSnap.nextLanes} />}
          {navFuel && navFuel.aheadM <= FUEL_STOP_ALERT_AHEAD_M && (
            <p className="nav-banner__fuel">
              <FuelIcon size={16} className="nav-banner__fuelicon" />
              <span>
                Fuel stop {navFuel.number}: {navFuel.stop.station.name} ·{' '}
                {navFuel.aheadM <= 20 ? 'at the turn-off' : `in ${formatDistance(navFuel.aheadM)}`} ·{' '}
                {formatDistance(navFuel.stop.offRouteM)} off the route
              </span>
            </p>
          )}
          {aheadHazard && (
            <div className="nav-banner__hazard" role="alert">
              <AlertIcon size={20} className="nav-banner__hazardicon" />
              <div className="nav-banner__hazardtext">
                <b>{HAZARD_LABEL[aheadHazard.report.kind]} ahead · {formatDistance(aheadHazard.aheadM)}</b>
                <span>
                  Reported {hazardAgo(Math.max(0, hazardNow - aheadHazard.report.at))}
                  {aheadHazard.report.confirms > 1 ? ` · ${aheadHazard.report.confirms} reports` : ''} by drivers on this relay.
                  Not an official road notice.
                </span>
              </div>
              <button
                ref={findWayRef}
                className="btn btn--secondary btn--sm nav-banner__hazardbtn"
                type="button"
                disabled={findingWay || navSnap.offRoute || !driver}
                title={navSnap.offRoute ? 'Koro Maps is already finding a new way.' : 'Plan a new way from here that keeps away from this spot.'}
                onClick={() => { void findNewWay(aheadHazard.report); }}
              >
                {findingWay ? 'Looking…' : 'Find a new way'}
              </button>
            </div>
          )}
          {!navSnap.arrived && (keepRoute || navDetoured || navSnap.offRoute) && (
            <div className="nav-banner__keep">
              <button
                ref={keepRouteBtnRef}
                className={`btn btn--sm nav-banner__keepbtn ${keepRoute ? 'btn--primary' : 'btn--secondary'}`}
                type="button"
                aria-pressed={keepRoute}
                title={keepRoute
                  ? 'Koro Maps keeps your planned route and plans no new one. Press again to allow a new route.'
                  : 'Go back to your planned route. Koro Maps keeps it until you are back on it.'}
                onClick={toggleKeepRoute}
              >
                Keep my route
              </button>
              <p className="nav-banner__keepnote">
                {keepRoute
                  ? 'Return to your planned route. Press again to allow a new route.'
                  : navDetoured
                    ? 'A new way was planned. Go back to your planned route.'
                    : 'Return to your planned route instead of using a new one.'}
              </p>
            </div>
          )}
          {!navSnap.arrived && (
            <div className="nav-banner__report">
              {!offline && hazardRelay === 'ok' ? (
                <>
                  <span className="t-micro faint">Report for other drivers</span>
                  <div className="nav-banner__reportbtns" role="group" aria-label="Report a road problem for other drivers">
                    <button
                      ref={(el) => { reportBtnRefs.current.closure = el; }}
                      className="btn btn--secondary btn--sm"
                      type="button"
                      disabled={!driver || reporting !== null}
                      title={driver ? 'Report this spot as a road closed for other drivers on this relay.' : 'Waiting for a GPS fix.'}
                      onClick={() => { void sendReport('closure'); }}
                    >
                      {reporting === 'closure' ? 'Sending…' : 'Road closed'}
                    </button>
                    <button
                      ref={(el) => { reportBtnRefs.current.hazard = el; }}
                      className="btn btn--secondary btn--sm"
                      type="button"
                      disabled={!driver || reporting !== null}
                      title={driver ? 'Report a hazard at this spot for other drivers on this relay.' : 'Waiting for a GPS fix.'}
                      onClick={() => { void sendReport('hazard'); }}
                    >
                      {reporting === 'hazard' ? 'Sending…' : 'Hazard'}
                    </button>
                  </div>
                </>
              ) : (
                <p className="nav-banner__reportnote">{hazardRelayNote(offline, hazardRelay)}</p>
              )}
              {reportMsg && <p className="nav-banner__reportmsg" role="status">{reportMsg}</p>}
            </div>
          )}
          {navNotice && <p className="nav-banner__notice" role="alert">{navNotice}</p>}
          <span className="sr-only" aria-live="polite">
            {navSnap.arrived
              ? 'You have arrived at your destination.'
              : navSnap.offRoute
                ? 'You are off your route. Return to your route.'
                : navSnap.next?.instruction ?? ''}
          </span>
        </section>
      )}

      {navActive && navSnap && (
        <div className="nav-bar" role="region" aria-label="Live guidance controls">
          <div className="nav-bar__info">
            <span className="nav-bar__remaining">
              {navSnap.arrived
                ? 'Arrived'
                : `${formatDistance(navSnap.remainingM)} · ${formatDuration(navSnap.remainingS)}`}
            </span>
            <span
              className="nav-bar__sub"
              title={navSnap.speedLimitKph != null && !navSnap.arrived ? 'Speed limit from OpenStreetMap map data.' : undefined}
            >
              {navSnap.speedKph != null && !navSnap.arrived ? `${navSnap.speedKph} km/h · ` : ''}
              {navSnap.speedLimitKph != null && !navSnap.arrived ? `limit ${navSnap.speedLimitKph} km/h · ` : ''}
              {navSnap.arrived
                ? 'Trip complete'
                : driver
                  ? (offline ? 'Following your position · Offline' : 'Following your position')
                  : (offline ? 'Offline · Waiting for a GPS fix…' : 'Waiting for a GPS fix…')}
            </span>
            {navFuel && (
              <span className="nav-bar__fuel">
                <FuelIcon size={14} className="nav-bar__fuelicon" />
                Fuel stop {navFuel.number}: {navFuel.stop.station.name} ·{' '}
                {navFuel.aheadM <= 20 ? 'at the turn-off' : `in ${formatDistance(navFuel.aheadM)}`}
              </span>
            )}
          </div>
          <div className="nav-bar__actions">
            <button
              className="btn btn--secondary btn--sm"
              type="button"
              aria-pressed={keepAwake}
              disabled={!wakeOk}
              title={
                !wakeOk
                  ? 'This browser cannot keep the screen on. Keep the screen on yourself while you drive.'
                  : keepAwake
                    ? (wakeHeld ? 'The screen stays on while guidance runs.' : 'The browser has not kept the screen on yet.')
                    : 'The screen may dim, and guidance stops when it does.'
              }
              onClick={toggleKeepAwake}
            >
              {!wakeOk ? 'No screen lock' : keepAwake ? 'Keep screen on' : 'Keep screen on: off'}
            </button>
            <button
              className="btn btn--secondary btn--sm"
              type="button"
              aria-pressed={navMuted}
              disabled={!voiceAvailable()}
              onClick={toggleNavMute}
            >
              {!voiceAvailable() ? 'No voice' : navMuted ? 'Voice off' : 'Voice on'}
            </button>
            <button className="btn btn--primary btn--sm" type="button" onClick={endNavigation}>
              {navSnap.arrived ? 'Done' : 'End'}
            </button>
          </div>
          <span className="attrib nav-bar__attrib">© OpenStreetMap contributors</span>
        </div>
      )}

      {!searching && !quickOpen && !picking && !navActive && (
        <div className={`map-tools${panel !== 'none' ? ' map-tools--sheet' : ''}`} role="group" aria-label="Map controls">
          <button
            className={`fab fab--small map-compass${Math.abs(bearing) > 0.5 ? ' map-compass--turned' : ''}`}
            type="button"
            onClick={resetNorth}
            aria-label="Compass: point the map north"
            title="Point the map north"
          >
            <span className="map-compass__needle" style={{ transform: `rotate(${compassAngle(bearing)}deg)` }}>
              <CompassIcon />
            </span>
          </button>
          <div className="zoom-pill">
            <button className="zoom-btn" type="button" onClick={zoomIn} aria-label="Zoom in">
              <PlusIcon />
            </button>
            <button className="zoom-btn" type="button" onClick={zoomOut} aria-label="Zoom out">
              <MinusIcon />
            </button>
          </div>
          <button className="fab fab--small" type="button" onClick={openLayers} aria-label="Map layers">
            <LayersIcon />
          </button>
          <button
            className={`fab fab--small${tracker.state.active ? ' fab--rec-on' : ''}`}
            type="button"
            onClick={() => { rememberSheetOpener(); setPanel('tracks'); }}
            aria-label={tracker.state.active ? 'Recording a track: open tracks' : 'Record a GPS track'}
          >
            <RecordIcon />
          </button>
          <button
            className="fab fab--state"
            type="button"
            onClick={recentre}
            aria-label={`Show all of ${activeRegion.name}`}
            title={`Show all of ${activeRegion.name}`}
          >
            <StateIcon /> {activeRegion.allLabel}
          </button>
        </div>
      )}

      {quickOpen && (
        <section
          className="results results--quick"
          aria-label="Search suggestions"
          onKeyDown={(e) => {
            // Escape closes the suggestions from anywhere in the list, not only in the search box.
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            clearSearch();
          }}
        >
          <div className="results__head">
            <span className="t-micro faint">Where to?</span>
            <button className="results__close" type="button" onClick={clearSearch}>Cancel</button>
          </div>
          <ul className="results__list">
            <li>
              <button
                className="result"
                type="button"
                onClick={() => { clearSearch(); openLucky(); }}
              >
                <span className="result__icon"><DiceIcon size={20} /></span>
                <span className="result__main">
                  <span className="result__name">Lucky Dip</span>
                  <span className="result__sub">A random new place near your past trips</span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      )}

      {searching && !picking && (
        <SearchResults
          query={query}
          results={results}
          notice={pickingStart ? 'Pick where this route starts.' : addingStop ? stopNotice : null}
          capped={results.length >= MAX_POI_RESULTS}
          onPick={(d) => chooseDestination(d)}
          onUseMyLocation={pickingStart && myLoc ? () => applyStart(null) : null}
          onClose={clearSearch}
        />
      )}

      {driveSheetVisible && destination && routeResult && activity === 'car' && !navActive && (
        <button className="nav-start" type="button" style={{ bottom: sheetH + 14 }} onClick={startNavigation}>
          <LocateIcon /> Start
        </button>
      )}

      {driveSheetVisible && destination && routeResult && (
        <DriveSheet
          destination={destination}
          route={routeResult}
          activity={activity}
          onChangeActivity={changeActivity}
          transit={activity === 'pt' ? transitPlan : null}
          ptMode={ptMode}
          live={liveCheck}
          onTogglePtMode={changePtMode}
          leaveAt={leaveAt}
          onChangeLeaveAt={changeLeaveAt}
          pickerReturnRef={pickerReturnRef}
          arriveBy={arriveBy}
          onChangeArriveBy={changeArriveBy}
          avoidBack={avoidBack}
          onToggleBack={toggleBackRoads}
          preferMain={preferMain}
          onToggleMain={toggleMainRoads}
          car={activeCar}
          fuelPlan={fuelPlan}
          fuelFailed={fuelFailed}
          priceNote={priceNote}
          // The host reopening their own invite link is not a guest of that drive.
          invited={invited && !(groupRoom && groupRole === 'host')}
          offline={offline}
          stopsAccepted={stopsAccepted}
          rootRef={driveSheetRef}
          planScroll={planScrollRef}
          groupStops={groupStops}
          groupCount={groupRoom && !offline ? Math.max(1, group.members.length) : undefined}
          groupFull={groupRoom && !offline && group.status === 'full'}
          stops={viaStops}
          onAddStop={startAddStop}
          onRemoveStop={removeStop}
          maxStops={MAX_ROUTE_STOPS}
          onOpenGroup={!ptMode && groupRoom && !offline ? () => leavePlan(() => setPanel('group')) : undefined}
          onOpenGarage={() => leavePlan(openGarage)}
          onOpenSafety={() => leavePlan(() => openSafety('drive'))}
          onInvite={() => leavePlan(openInvite)}
          onShowStops={() => { setAlertOpen(false); setStopsAccepted(true); }}
          onStart={activity === 'car' && !navActive ? startNavigation : undefined}
          trackWarnings={trackWarningList}
          hazards={routeHazards}
          elevation={routeElev}
          startName={originLabel}
          startIsMyLocation={startIsMyLocation}
          hasMyLocation={myLoc != null}
          startIsDefault={startPlace == null}
          onPickStart={openStartPick}
          onUseMyLocation={() => applyStart(null)}
          onStartFromHere={startFromHere}
          onBackToResults={planSearch != null ? backToResults : null}
          onClose={closePlan}
        />
      )}

      {driveSheetVisible && destination && !routeResult && (
        <section
          className="sheet sheet--drive"
          aria-label="Drive plan"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            // Escape inside the departure calendar closes only the calendar, not the plan.
            if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;
            e.stopPropagation();
            closePlan();
          }}
        >
          <div className="sheet__head">
            <div className="sheet__titles">
              <h2 className="t-title">{destination.name}</h2>
              <p className="t-caption">{activity === 'pt' ? 'Public transport plan' : 'Drive plan'}</p>
            </div>
            <button ref={fallbackCloseRef} className="sheet__close" type="button" onClick={closePlan} aria-label="Close drive plan">
              <CloseIcon />
            </button>
          </div>
          {planSearch != null && <BackToResultsBar onBack={backToResults} />}
          <div className="sheet__body">
            {!ptMode && (
              <RouteStops stops={viaStops} onAddStop={startAddStop} onRemoveStop={removeStop} maxStops={MAX_ROUTE_STOPS} />
            )}
            {ptMode ? (
              <div className="pt-modebar">
                <span className="pt-modebar__badge"><TransitIcon size={16} /> Public transport planner</span>
                <button className="btn btn--ghost btn--sm" type="button" onClick={() => changePtMode(false)}>Turn off</button>
              </div>
            ) : (
              /* A missing route for one mode is often fine in another (no driving road, but a trail or a bus). */
              <ActivityRow activity={activity} onChange={changeActivity} />
            )}
            {activity === 'pt' && (
              <LeavePicker
                leaveAt={leaveAt}
                onChange={changeLeaveAt}
                mode={arriveBy ? 'arrive' : 'leave'}
                onModeChange={(m) => changeArriveBy(m === 'arrive')}
              />
            )}
            {routeError ? (
              <div className="fuel-warn" role="status">
                <AlertIcon className="fuel-warn__icon" />
                <div>
                  <b>{activity === 'pt' ? 'No public transport route' : 'No route on this map'}</b>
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
          synced={!!account}
          syncLoading={syncPending}
          syncLabel={account ? 'Loading your garage from your account…' : 'Checking your account…'}
          syncError={syncLoadError}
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
          signedIn={!!account}
          relayDown={group.status === 'reconnecting'}
          onClose={() => setPanel('drive')}
        />
      )}

      {panel === 'friends' && (
        <FriendsSheet
          user={account}
          api={friends}
          onOpenAccount={() => { setAccountNotice(null); keepSafetyChain(); setPanel('account'); }}
          onClose={() => setPanel(destination ? 'drive' : 'none')}
        />
      )}

      {panel === 'account' && (
        <AccountSheet
          user={account}
          onOpenFriends={() => { setAccountNotice(null); keepSafetyChain(); setPanel('friends'); }}
          config={authConfig}
          notice={accountNotice ?? sessionNotice}
          offline={offline}
          themePref={themePref}
          effectiveTheme={mapTheme}
          onTheme={changeThemePref}
          ptMode={ptMode}
          onPtMode={changePtMode}
          onUser={(u) => { applyAccount(u); setAccountNotice(null); shareAccountChange(u); }}
          onClose={() => { setAccountNotice(null); setPanel(destination ? 'drive' : 'none'); }}
        />
      )}

      {panel === 'layers' && (
        <LayersSheet
          prefs={layerPrefs}
          onChange={changeLayers}
          tracksStatus={tracksStatus}
          terrainStatus={terrainStatus === 'ready' && !contours ? 'loading' : terrainStatus}
          elevationAtCentre={centreEle}
          onRetryTracks={() => setTracksAttempt((n) => n + 1)}
          onRetryTerrain={() => setTerrainAttempt((n) => n + 1)}
          onClose={() => setPanel('none')}
        />
      )}

      {panel === 'tracks' && (
        <TrackSheet
          tracker={tracker}
          viewingId={viewTrackId}
          onView={setViewTrackId}
          onClose={() => setPanel('none')}
        />
      )}

      {panel === 'safety' && (
        <SafetySheet
          initialReceived={receivedSos}
          relay={sosRelay}
          emergencyCount={friends.emergencyCount}
          onOpenFriends={() => { setReceivedSos(null); keepSafetyChain(); setPanel('friends'); }}
          onActiveChange={onSosActiveChange}
          onClose={() => {
            setReceivedSos(null);
            const stillActive = readActiveSos();
            setStoredSos(stillActive);
            setSosSheetActive(!!stillActive);
            setPanel(safetyReturn === 'auto' ? (destination ? 'drive' : 'none') : safetyReturn);
            requestAnimationFrame(() => {
              const opener = safetyOpenerRef.current;
              safetyOpenerRef.current = null;
              if (opener && opener.isConnected) {
                opener.focus();
                return;
              }
              // The chip that opened it was re-mounted: focus the new Safety chip.
              safetyChipRef.current?.focus();
            });
          }}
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

      {luckyOpen && (
        <LuckyDipDialog pick={lucky} loading={luckyLoading} onPlan={planLucky} onSpin={spinLucky} onClose={closeLucky} />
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

      <div className={`bottom ${searching || quickOpen || sheetOpen || picking || navActive || groupAlerts.length > 0 ? 'bottom--hidden' : ''}`}>
        <div className="bottom__left">
          {tracker.state.active && (
            <button type="button" className="rec-pill" onClick={() => { rememberSheetOpener(); setPanel('tracks'); }}>
              <span className="rec-dot" aria-hidden="true" />
              <span>
                {tracker.state.paused ? 'Paused' : 'Recording'} · {recClock(tracker.stats?.durationS ?? 0)} · {formatDistance(tracker.stats?.distanceM ?? 0)}
              </span>
            </button>
          )}
          {loaded && (basemapState === 'idle' || basemapState === 'loading') && (
            <span className="attrib" role="status">Loading the map…</span>
          )}
          {scale && (
            <span className="scale" role="img" aria-label={`Map scale: ${scale.label}`}>
              <span className="scale__bar" style={{ width: scale.width }} />
              <span className="scale__label">{scale.label}</span>
            </span>
          )}
          <span className="attrib">© OpenStreetMap contributors</span>
        </div>
        <div className="bottom__actions">
          <button
            className="fab fab--state fab--state--bottom"
            type="button"
            onClick={recentre}
            aria-label={`Show all of ${activeRegion.name}`}
            title={`Show all of ${activeRegion.name}`}
          >
            <StateIcon /> {activeRegion.allLabel}
          </button>
          {(myLoc != null || panned) && (
            <button
              className="fab fab--small fab--locate"
              type="button"
              onClick={() => locateMe(locateOffset())}
              aria-label={myLoc != null ? 'Centre the map on my location' : 'Show all of Victoria'}
              title={myLoc != null ? 'Centre the map on my location' : 'Show all of Victoria'}
            >
              <LocateIcon />
            </button>
          )}
          {!ptMode && (
            <button className="fab fab--small" type="button" onClick={openGarage} aria-label="Garage">
              <CarIcon />
            </button>
          )}
          <button
            className="fab fab--small"
            type="button"
            onClick={toggleTheme}
            aria-label={mapTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {mapTheme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
        </div>
      </div>

      {groupAlerts.length > 0 && (
        <GroupAlert
          key={groupAlerts[0].request.id}
          kind={groupAlerts[0].kind}
          request={groupAlerts[0].request}
          onClose={dismissGroupAlert}
        />
      )}

      {/* Inside .screen so it shares its stacking context: the pill sits over the map
          and under every sheet, result list and guidance bar (z-index 6 vs 20 and up).
          Live guidance and picking a stop on the map are focused screens: like the map
          tools, the pill steps aside so nothing sits behind the guidance bar or the
          pick foot. */}
      {!navActive && !picking && <DataStatus />}
    </main>
  );
}
