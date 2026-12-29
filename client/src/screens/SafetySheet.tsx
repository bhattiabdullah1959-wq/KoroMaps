import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  GUIDE_BOOKMARKS_KEY, GUIDE_CARDS, GUIDE_CATEGORIES, guideCard, guideCardsFor, guideForSos, parseGuideBookmarks, toggleGuideBookmark,
  type GuideCategoryId,
} from '../data/fieldGuide.ts';
import { elevationAt, loadElevationGrid } from '../data/elevation.ts';
import {
  SOS_CATEGORIES, SOS_TTL_HOURS, decodeSos, encodeSos, isSosExpired, makeSosSignal, sosCategory, sosExpiresAt, sosIntervalLabel,
  sosIntervalSeconds, sosPositionText, sosShareText, sosTimeText, type SosCategoryId, type SosSignal,
} from '../data/sos.ts';
import { addTrailPoint, clearSos, newTrail, readActiveSos, readSosTrail, writeActiveSos, writeSosTrail, type SosTrail } from '../data/sosStore.ts';
import { BATTERY_PRESETS, readManualBatteryPct, resolveBatteryPct, writeManualBatteryPct } from '../data/battery.ts';
import { AlertIcon, CarIcon, CheckIcon, CloseIcon, CompassIcon, CopyIcon, HazardIcon, PlusIcon } from '../components/icons';
import type { SosRelayInfo } from '../useSosRelay';
import '../styles/safety.css';

type Props = {
  /** An SOS decoded from a `#sos=` link on the page URL. */
  initialReceived?: SosSignal | null;
  /** How the SOS relay board is doing on this device. */
  relay?: SosRelayInfo | null;
  /** Friends marked as emergency contacts on this account. */
  emergencyCount?: number;
  /** Opens the Friends sheet to manage emergency contacts. */
  onOpenFriends?: () => void;
  /** Tells the map as soon as an SOS starts or ends, while this sheet is still open. */
  onActiveChange?: (active: boolean) => void;
  onClose: () => void;
};

type View =
  | { kind: 'home' }
  | { kind: 'active' }
  | { kind: 'received' }
  | { kind: 'guide' }
  | { kind: 'guide-cat'; cat: GuideCategoryId }
  | { kind: 'card'; id: string; backTo: 'guide' | GuideCategoryId | 'sos' | 'received' };

type GeoState = 'locating' | 'ok' | 'denied' | 'unavailable' | 'error';

type ActiveSos = {
  category: SosCategoryId;
  createdAt: number;
  fix: { lat: number; lng: number; acc: number | null } | null;
  elevationM: number | null;
  batteryPct: number | null;
  geo: GeoState;
  /** Bumped by "Try location again" to restart the position watch. */
  geoAttempt: number;
};

type BatteryLike = {
  level: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function elapsedText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return 'under 1 minute';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

function remainingText(ms: number): string {
  const min = Math.max(0, Math.ceil(ms / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

function geoText(geo: GeoState): string {
  if (geo === 'denied') return 'Location is blocked for this site. Turn it on in the browser settings, then try again.';
  if (geo === 'unavailable') return 'No position yet. Move to open sky and try again.';
  if (geo === 'error') return 'No position yet. Try again in a moment.';
  return 'Getting your position… allow Location for this site.';
}

function CategoryIcon({ id }: { id: GuideCategoryId }): ReactNode {
  if (id === 'first-aid') return <PlusIcon size={18} />;
  if (id === 'recovery') return <CarIcon size={18} />;
  if (id === 'bushfire') return <HazardIcon size={18} />;
  return <CompassIcon size={18} />;
}

/**
 * Safety sheet: emergency SOS presets with a compact code, and the offline field guide.
 * Everything is made on the device. Sharing is done by the person through the share sheet
 * or a copied message; Koro Maps does not alert anyone by itself.
 */
export function SafetySheet({ initialReceived = null, relay = null, emergencyCount = 0, onOpenFriends = undefined, onActiveChange = undefined, onClose }: Props) {
  const [boot] = useState(() => ({ stored: readActiveSos(), received: initialReceived }));
  const [view, setView] = useState<View>(() => (boot.received ? { kind: 'received' } : boot.stored ? { kind: 'active' } : { kind: 'home' }));
  const [active, setActive] = useState<ActiveSos | null>(() => {
    if (!boot.stored) return null;
    return {
      category: boot.stored.category,
      createdAt: boot.stored.createdAt,
      fix: { lat: boot.stored.lat, lng: boot.stored.lng, acc: null },
      elevationM: boot.stored.elevationM,
      batteryPct: boot.stored.batteryPct,
      geo: 'locating',
      geoAttempt: 0,
    };
  });
  const [received, setReceived] = useState<SosSignal | null>(boot.received);
  const [trailCount, setTrailCount] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<SosCategoryId | null>(null);
  const [count, setCount] = useState(3);
  const [endConfirm, setEndConfirm] = useState(false);
  const [manualBatteryPct, setManualBatteryPct] = useState<number | null>(() => readManualBatteryPct());
  const [browserBatteryPct, setBrowserBatteryPct] = useState<number | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(GUIDE_BOOKMARKS_KEY);
      return raw ? parseGuideBookmarks(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  });

  const closeRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const endBtnRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const firstViewRef = useRef(true);
  const wasEndConfirmRef = useRef(false);
  const wasGeoRef = useRef<GeoState | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const trailRef = useRef<SosTrail | null>(null);
  const eleRequested = useRef(false);
  const hiddenAtRef = useRef<number | null>(null);
  const activeRef = useRef<ActiveSos | null>(active);
  activeRef.current = active;
  const activeKey = active ? `${active.createdAt}:${active.category}` : '';
  useEffect(() => {
    onActiveChange?.(!!activeKey);
  }, [activeKey, onActiveChange]);

  const appUrl = typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}`;

  /** The current SOS signal: only exists once a position fix is known. */
  const signal = useMemo<SosSignal | null>(() => {
    if (!active || !active.fix) return null;
    try {
      return makeSosSignal({
        category: active.category,
        lat: active.fix.lat,
        lng: active.fix.lng,
        elevationM: active.elevationM,
        batteryPct: active.batteryPct,
        createdAt: active.createdAt,
      });
    } catch {
      return null;
    }
  }, [active]);

  const code = signal ? encodeSos(signal) : '';
  const message = signal ? sosShareText(signal, appUrl) : '';

  const cat = active ? sosCategory(active.category) : null;
  const activeGuide = active ? guideForSos(active.category) : null;
  const expiresAt = active ? active.createdAt + SOS_TTL_HOURS * 3600 * 1000 : 0;
  const activeExpired = active ? now >= expiresAt : false;
  const intervalS = active ? sosIntervalSeconds(Math.max(0, (now - active.createdAt) / 60000), active.batteryPct) : null;

  const rec = received;
  const recCat = rec ? sosCategory(rec.category) : null;
  const recExpired = rec ? isSosExpired(rec, now) : false;
  const recGuide = rec ? guideForSos(rec.category) : null;

  const guideCat = view.kind === 'guide-cat' ? GUIDE_CATEGORIES.find((c) => c.id === view.cat) ?? null : null;
  const card = view.kind === 'card' ? guideCard(view.id) : null;
  const cardCat = card ? GUIDE_CATEGORIES.find((c) => c.id === card.category)?.title ?? '' : '';

  const flash = (text: string) => {
    setNotice(text);
    if (noticeTimer.current != null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  };

  const copy = async (text: string, ok: string) => {
    const done = await copyText(text);
    flash(done ? ok : 'Could not copy. Select the text and copy it.');
  };

  function startSos(category: SosCategoryId) {
    // Whole seconds: the SOS code stores the start time in seconds, so keeping milliseconds
    // here would make the resumed SOS and its saved trail look like different SOSs.
    const createdAt = Math.floor(Date.now() / 1000) * 1000;
    eleRequested.current = false;
    trailRef.current = null;
    setTrailCount(0);
    setEndConfirm(false);
    setNotice(null);
    setActive({
      category,
      createdAt,
      fix: null,
      elevationM: null,
      batteryPct: resolveBatteryPct(browserBatteryPct, readManualBatteryPct()),
      geo: 'locating',
      geoAttempt: 0,
    });
    setView({ kind: 'active' });
  }

  function chooseCategory(category: SosCategoryId) {
    setNotice(null);
    if (category === 6) {
      setCount(3);
      setPending(6);
      return;
    }
    startSos(category);
  }

  function startFromCard(category: SosCategoryId) {
    if (category === 6) {
      setCount(3);
      setPending(6);
      setView({ kind: 'home' });
      return;
    }
    startSos(category);
  }

  function cancelCountdown() {
    setPending(null);
  }

  function endActive() {
    clearSos();
    setActive(null);
    trailRef.current = null;
    setTrailCount(0);
    setEndConfirm(false);
    setNotice(null);
    setView({ kind: 'home' });
  }

  function retryLocation() {
    setActive((a) => (a ? { ...a, geo: 'locating', geoAttempt: a.geoAttempt + 1 } : a));
  }

  function toggleSaved(id: string) {
    setBookmarks((prev) => {
      const next = toggleGuideBookmark(prev, id);
      try {
        localStorage.setItem(GUIDE_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function openCode(e: FormEvent) {
    e.preventDefault();
    const found = decodeSos(codeInput);
    if (!found) {
      setReceiveError('That is not a Koro Maps SOS code. Check the code and try again.');
      return;
    }
    setReceiveError(null);
    setCodeInput('');
    setReceived(found);
    setView({ kind: 'received' });
  }

  async function share() {
    if (!signal) return;
    const text = sosShareText(signal, appUrl);
    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string }) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title: 'Koro Maps SOS', text });
        flash('SOS shared.');
        return;
      } catch (err) {
        if ((err as { name?: string } | null)?.name === 'AbortError') return;
      }
    }
    const done = await copyText(text);
    flash(done ? 'Copied the SOS message. Paste it into a message or email.' : 'Could not share or copy. Select the SOS code and copy it.');
  }

  function goBack() {
    if (view.kind === 'guide') setView({ kind: 'home' });
    else if (view.kind === 'guide-cat') setView({ kind: 'guide' });
    else if (view.kind === 'received') setView({ kind: 'home' });
    else if (view.kind === 'card') {
      if (view.backTo === 'guide') setView({ kind: 'guide' });
      else if (view.backTo === 'sos') setView(active ? { kind: 'active' } : { kind: 'home' });
      else if (view.backTo === 'received') setView(received ? { kind: 'received' } : { kind: 'home' });
      else setView({ kind: 'guide-cat', cat: view.backTo });
    } else setView({ kind: 'home' });
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (pending != null) {
      cancelCountdown();
      return;
    }
    if (view.kind !== 'home' && view.kind !== 'active') {
      goBack();
      return;
    }
    onClose();
  };

  // Focus the close button when the sheet opens; clear the notice timer on unmount.
  useEffect(() => {
    closeRef.current?.focus();
    return () => {
      if (noticeTimer.current != null) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  // Escape keeps working when focus has fallen to the page body, for example after the
  // focused button disappears on a view change. An Escape from inside the sheet is handled
  // by the section and stopped there, so this listener does not run for it.
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pending != null) cancelCountdown();
      else if (view.kind !== 'home' && view.kind !== 'active') goBack();
      else onClose();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [pending, view, active, received, onClose]);

  // Each view starts at the top of the body: without this the previous view's scroll
  // position carried over and hid the first lines (for example the "Sent" row).
  const viewKey = view.kind === 'card'
    ? `card:${view.id}`
    : view.kind === 'guide-cat'
      ? `cat:${view.cat}`
      : view.kind === 'received'
        ? `received:${rec?.createdAt ?? 0}`
        : view.kind;
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [viewKey, pending]);

  // A notice belongs to the view that raised it. Clear it (and its timer) when the view
  // changes, so a message such as "Copied the coordinates." never shows on the home view
  // or on another SOS.
  useEffect(() => {
    if (noticeTimer.current != null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = null;
    setNotice(null);
  }, [viewKey]);

  // A new view, or cancelling the General SOS countdown, removes the button that was
  // pressed and used to drop keyboard focus on the page body. Move focus to the Back button
  // when the view has one, otherwise to the sheet title, so Tab, Enter and Escape keep
  // working from the new view. Nothing moves when focus is still inside the sheet, for
  // example on Back itself.
  useEffect(() => {
    if (firstViewRef.current) {
      firstViewRef.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      const a = document.activeElement;
      if (a && a !== document.body && rootRef.current?.contains(a)) return;
      (backRef.current ?? titleRef.current)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [viewKey, pending]);

  // The End SOS button swaps with the "End this SOS?" confirm row, and the confirm row swaps
  // back with the button. Keep focus on the safe choice ("Keep SOS active") when the confirm
  // opens, and on the End SOS button when it closes without ending the SOS.
  useEffect(() => {
    const was = wasEndConfirmRef.current;
    wasEndConfirmRef.current = endConfirm;
    if (was === endConfirm) return;
    const frame = requestAnimationFrame(() => {
      const a = document.activeElement;
      if (a && a !== document.body && rootRef.current?.contains(a)) return;
      if (endConfirm) keepRef.current?.focus();
      else if (view.kind === 'active') endBtnRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [endConfirm, view.kind]);

  // "Try location again" is removed while the retry runs and comes back when the fix fails
  // again. Pressing it used to drop keyboard focus on the page body, so put focus back on
  // the button when it returns, or on the sheet title if the position came back instead.
  const activeGeo = active?.geo ?? null;
  useEffect(() => {
    const was = wasGeoRef.current;
    wasGeoRef.current = activeGeo;
    if (was !== 'locating' || activeGeo == null || activeGeo === 'locating') return;
    const frame = requestAnimationFrame(() => {
      const a = document.activeElement;
      if (a && a !== document.body && rootRef.current?.contains(a)) return;
      (retryRef.current ?? titleRef.current)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [activeGeo]);

  // Reopen the breadcrumb trail of a resumed SOS.
  useEffect(() => {
    if (!boot.stored) return;
    const saved = readSosTrail();
    if (saved && saved.category === boot.stored.category && Math.abs(saved.createdAt - boot.stored.createdAt) <= 1000) {
      trailRef.current = saved;
      setTrailCount(saved.points.length);
    }
  }, [boot]);

  // A slow clock keeps "elapsed" and "expires in" fresh while the sheet is open.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(id);
  }, []);

  // General SOS counts down 3-2-1 before it starts; Cancel stops it.
  useEffect(() => {
    if (pending == null) return;
    cancelRef.current?.focus();
    if (count <= 0) {
      const chosen = pending;
      setPending(null);
      startSos(chosen);
      return;
    }
    const id = window.setTimeout(() => setCount((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
    // startSos only uses stable setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, count]);

  // Position watch while the SOS is active: every fix refreshes the stored code and adds
  // a breadcrumb when one is due (first point, 25 m moved, or the timed interval).
  const watchCategory = active?.category ?? null;
  const watchCreatedAt = active?.createdAt ?? 0;
  const watchAttempt = active?.geoAttempt ?? 0;
  useEffect(() => {
    if (watchCategory == null || activeExpired) return;
    const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation;
    if (!geo) {
      setActive((a) => (a && a.geo !== 'unavailable' ? { ...a, geo: 'unavailable' } : a));
      return;
    }
    const watchId = geo.watchPosition(
      (pos) => {
        const a = activeRef.current;
        if (!a) return;
        const { latitude, longitude, accuracy } = pos.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        let sig: SosSignal;
        try {
          sig = makeSosSignal({
            category: a.category,
            lat: latitude,
            lng: longitude,
            elevationM: a.elevationM,
            batteryPct: a.batteryPct,
            createdAt: a.createdAt,
          });
        } catch {
          return;
        }
        writeActiveSos(sig);
        const at = Date.now();
        const elapsedMin = Math.max(0, (at - a.createdAt) / 60000);
        const cadence = sosIntervalSeconds(elapsedMin, sig.batteryPct);
        const current = trailRef.current && trailRef.current.category === a.category && trailRef.current.createdAt === a.createdAt
          ? trailRef.current
          : newTrail(sig);
        const nextTrail = addTrailPoint(
          current,
          { lat: sig.lat, lng: sig.lng, acc: accuracy, bat: sig.batteryPct, ele: sig.elevationM },
          at,
          cadence,
        );
        if (nextTrail !== trailRef.current) {
          trailRef.current = nextTrail;
          writeSosTrail(nextTrail);
          setTrailCount(nextTrail.points.length);
        }
        const acc = Number.isFinite(accuracy) ? Math.max(0, Math.round(accuracy)) : null;
        setActive((prev) => (prev && prev.createdAt === a.createdAt
          ? { ...prev, geo: 'ok', fix: { lat: sig.lat, lng: sig.lng, acc } }
          : prev));
      },
      (err) => {
        const next: GeoState = err.code === 1 ? 'denied' : err.code === 3 ? 'error' : 'unavailable';
        setActive((a) => (a && a.geo !== next ? { ...a, geo: next } : a));
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 },
    );
    return () => geo.clearWatch(watchId);
  }, [watchCategory, watchCreatedAt, watchAttempt, activeExpired]);

  // Phone battery, when the browser offers it. Browsers that block the Battery
  // Status API (iOS Safari) keep `browserBatteryPct` null and use the preset below.
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
    if (typeof nav.getBattery !== 'function') return;
    let cancelled = false;
    let battery: BatteryLike | null = null;
    const apply = () => {
      if (cancelled || !battery || !Number.isFinite(battery.level)) return;
      setBrowserBatteryPct(Math.min(100, Math.max(0, Math.round(battery.level * 100))));
    };
    nav.getBattery().then((b) => {
      if (cancelled) return;
      battery = b;
      apply();
      b.addEventListener?.('levelchange', apply);
    }).catch(() => {});
    return () => {
      cancelled = true;
      battery?.removeEventListener?.('levelchange', apply);
    };
  }, []);

  // A manual preset (or a new browser reading) updates the active SOS battery at once.
  useEffect(() => {
    const pct = resolveBatteryPct(browserBatteryPct, manualBatteryPct);
    setActive((a) => (a && a.batteryPct !== pct ? { ...a, batteryPct: pct } : a));
  }, [browserBatteryPct, manualBatteryPct]);

  // Warn before closing or reloading the tab during an active SOS: closing the tab
  // stops the position watch and breadcrumbs in this web app.
  const sosActiveKey = activeKey;
  useEffect(() => {
    const isActive = (a: ActiveSos | null) => !!a && Date.now() < a.createdAt + SOS_TTL_HOURS * 3600 * 1000;
    if (!sosActiveKey || !isActive(activeRef.current)) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [sosActiveKey, activeExpired]);

  // Keep the screen awake while an SOS is active, when the browser supports it.
  useEffect(() => {
    if (!sosActiveKey || activeExpired) return;
    let cancelled = false;
    let sentinel: { release?: () => Promise<void> } | null = null;
    const request = async () => {
      const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> } };
      if (!nav.wakeLock || document.visibilityState === 'hidden') return;
      try {
        const lock = await nav.wakeLock.request('screen');
        if (cancelled) {
          void lock.release?.().catch?.(() => {});
          return;
        }
        sentinel = lock;
      } catch {
        // The browser refused the wake lock; the warning below still tells the user to keep it open.
      }
    };
    void request();
    const onVisible = () => { if (document.visibilityState === 'visible') void request(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      try { void sentinel?.release?.(); } catch { /* already released */ }
    };
  }, [sosActiveKey, activeExpired]);

  // If the tab was hidden during an active SOS, say that tracking paused when it returns.
  useEffect(() => {
    if (!sosActiveKey || activeExpired) {
      hiddenAtRef.current = null;
      return;
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (hiddenAtRef.current != null) {
        const away = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (away >= 1000) {
          flash('SOS tracking paused while Koro Maps was in the background. Keep this screen open so breadcrumbs and relay updates continue.');
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // flash only uses stable setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sosActiveKey, activeExpired]);

  // Elevation from the terrain grid, loaded once the first fix is known.
  const hasFix = active?.fix != null;
  const needElevation = view.kind === 'active' && hasFix && active?.elevationM == null;
  useEffect(() => {
    if (!needElevation || eleRequested.current) return;
    const fix = activeRef.current?.fix;
    if (!fix) return;
    eleRequested.current = true;
    let cancelled = false;
    loadElevationGrid().then((grid) => {
      if (cancelled) return;
      const ele = elevationAt(grid, fix.lng, fix.lat);
      if (ele != null && Number.isFinite(ele)) {
        const rounded = Math.round(ele);
        setActive((a) => (a && a.elevationM == null ? { ...a, elevationM: rounded } : a));
      }
    }).catch(() => {
      eleRequested.current = false;
    });
    return () => {
      cancelled = true;
    };
  }, [needElevation]);

  const currentBatteryPct = resolveBatteryPct(browserBatteryPct, manualBatteryPct);
  const batteryPresets = (
    <>
      <div className="battery-grid" role="group" aria-label="Phone battery preset">
        {BATTERY_PRESETS.map((p) => (
          <button
            key={p.label}
            className={`battery-btn${manualBatteryPct === p.value ? ' battery-btn--on' : ''}`}
            type="button"
            aria-pressed={manualBatteryPct === p.value}
            onClick={() => { writeManualBatteryPct(p.value); setManualBatteryPct(p.value); }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="safety-sec__cap">
        Current reading: {currentBatteryPct != null ? `${currentBatteryPct}%` : 'not known on this browser'}.
        {manualBatteryPct != null ? ' Using the preset you picked.' : ' Using the browser battery reading when available.'}
      </p>
    </>
  );

  const title = view.kind === 'home' ? 'Safety'
    : view.kind === 'active' ? 'SOS active'
      : view.kind === 'received' ? 'SOS received'
        : view.kind === 'guide-cat' && guideCat ? guideCat.title
          : view.kind === 'card' && card ? card.title
            : 'Field guide';

  const subtitle = view.kind === 'home' ? 'Emergency SOS and the offline field guide'
    : view.kind === 'active' && cat ? cat.label
      : view.kind === 'received' && recCat ? recCat.label
        : view.kind === 'guide' ? 'Stored in the app, opens with no signal'
          : view.kind === 'card' ? cardCat
            : view.kind === 'guide-cat' && guideCat ? `${guideCardsFor(guideCat.id).length} cards`
              : '';

  return (
    <section ref={rootRef} className="sheet sheet--safety" aria-label="Safety" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        {view.kind !== 'home' && view.kind !== 'active' && (
          <button ref={backRef} className="safety-back" type="button" onClick={goBack} aria-label="Back">
            <span aria-hidden="true">‹</span>
          </button>
        )}
        <div className="sheet__titles">
          <h2 ref={titleRef} className="t-title" tabIndex={-1}>{title}</h2>
          {subtitle && <p className="t-caption">{subtitle}</p>}
        </div>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close safety">
          <CloseIcon />
        </button>
      </div>

      <div className="safety-callwrap">
        <a className="safety-call" href="tel:000" aria-label="Call 000 for emergency help">
          <AlertIcon size={24} className="safety-call__icon" />
          <span className="safety-call__text">
            <b>Call 000</b>
            <small>Emergency: police, fire, ambulance</small>
          </span>
        </a>
      </div>

      <div ref={bodyRef} className="sheet__body safety-body">
        {notice && <p className="safety-notice" role="status">{notice}</p>}

        {view.kind === 'home' && (
          pending != null ? (
            <div className="sos-count" role="alert" aria-live="assertive">
              <p className="sos-count__text">General SOS starts in {count}…</p>
              <button ref={cancelRef} className="sos-count__cancel" type="button" onClick={cancelCountdown}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              {active && !activeExpired && (
                <button className="sos-resume" type="button" onClick={() => setView({ kind: 'active' })}>
                  <span className="sos-live__dot" aria-hidden="true" />
                  <span>Your {cat ? `${cat.label} ` : ''}SOS is still active. Open it.</span>
                </button>
              )}
              <section className="safety-sec" aria-labelledby="sos-heading">
                <h3 className="safety-sec__title" id="sos-heading">Emergency SOS</h3>
                <p className="safety-sec__cap">
                  Pick what happened. Koro Maps builds a code with your position, elevation, battery and a 48-hour expiry.
                  No code leaves this phone until you start an SOS. When you start one and a Koro relay is reachable, the code is sent to the relay in memory.
                  Emergency contacts who are signed in with notifications on get a Web Push alert, and other phones can pick it up.
                </p>
                <div className="sos-grid">
                  {SOS_CATEGORIES.map((c) => (
                    <button
                      key={c.code}
                      className={`sos-btn${c.code === 6 ? ' sos-btn--general' : ''}`}
                      type="button"
                      onClick={() => chooseCategory(c.code)}
                    >
                      <span className="sos-btn__num" aria-hidden="true">{c.code}</span>
                      <span className="sos-btn__text">
                        <b>{c.label}</b>
                        <small>{c.short}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="safety-sec" aria-labelledby="battery-heading">
                <h3 className="safety-sec__title" id="battery-heading">Phone battery</h3>
                <p className="safety-sec__cap">
                  iPhone Safari does not tell the browser the battery level. Pick a preset so friends and your SOS can show it.
                </p>
                {batteryPresets}
              </section>

              <section className="safety-sec" aria-labelledby="receive-heading">
                <h3 className="safety-sec__title" id="receive-heading">Got an SOS code?</h3>
                <form className="safety-form" onSubmit={openCode}>
                  <input
                    className="safety-input"
                    value={codeInput}
                    onChange={(e) => { setCodeInput(e.target.value); if (receiveError) setReceiveError(null); }}
                    placeholder="K1.… or paste the message"
                    aria-label="SOS code or message"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <button className="btn btn--secondary btn--sm" type="submit" disabled={!codeInput.trim()}>Open</button>
                </form>
                {receiveError && <p className="safety-error" role="alert">{receiveError}</p>}
                <p className="safety-sec__cap">Paste a code from a message or a link. Koro Maps shows the position and the matching guide.</p>
              </section>

              {onOpenFriends && (
                <section className="safety-sec" aria-labelledby="contacts-heading">
                  <h3 className="safety-sec__title" id="contacts-heading">Emergency contacts</h3>
                  <button className="guide-row" type="button" onClick={onOpenFriends}>
                    <span className="guide-row__icon" aria-hidden="true"><PlusIcon size={18} /></span>
                    <span className="guide-row__text">
                      <b>Friends and emergency contacts</b>
                      <small>
                        {emergencyCount > 0
                          ? `${emergencyCount} emergency contact${emergencyCount === 1 ? '' : 's'} can see your SOS through the Koro relay`
                          : 'Sign in, add friends and mark who should see your SOS'}
                      </small>
                    </span>
                    <span className="guide-row__go" aria-hidden="true">›</span>
                  </button>
                </section>
              )}

              <section className="safety-sec" aria-labelledby="guide-heading">
                <h3 className="safety-sec__title" id="guide-heading">Offline field guide</h3>
                <button className="guide-row" type="button" onClick={() => setView({ kind: 'guide' })}>
                  <span className="guide-row__icon" aria-hidden="true"><PlusIcon size={18} /></span>
                  <span className="guide-row__text">
                    <b>First aid, recovery, bushfire and survival</b>
                    <small>{GUIDE_CARDS.length} short cards that open with no signal</small>
                  </span>
                  <span className="guide-row__go" aria-hidden="true">›</span>
                </button>
              </section>

              <p className="guide-note">
                A guide only. It does not replace first-aid training or calling 000. SOS codes are made on your device.
                Koro Maps does not call 000; a relay can push an alert only to the emergency contacts you chose who turned notifications on.
              </p>
            </>
          )
        )}

        {view.kind === 'active' && active && cat && (
          <>
            <p className="sos-live"><span className="sos-live__dot" aria-hidden="true" />SOS active · {cat.label}</p>
            {activeExpired && (
              <p className="safety-warn" role="alert">
                This SOS code has expired (48 hours). End it and make a new one if you still need help.
              </p>
            )}
            <p className="safety-warn">
              Koro Maps does not call 000. Call 000 if you can, and share this SOS with someone who can get help.
            </p>
            <p className="safety-warn" role="status">
              Keep this screen open and the phone awake. Breadcrumbs and relay updates pause if you switch apps, lock the phone, or close the tab.
            </p>
            {relay && (
              relay.relayedAt ? (
                <p className="info-line" role="status">
                  SOS relay: sent to the Koro relay at {sosTimeText(relay.relayedAt)}. Other Koro Maps phones can pick it up and pass it on.
                  {relay.carried > 0 ? ` This phone has passed on ${relay.carried} other SOS code${relay.carried === 1 ? '' : 's'}.` : ''}
                </p>
              ) : relay.queued ? (
                <p className="info-line info-line--warn" role="status">
                  SOS relay: waiting for the connection. The code is in the outgoing queue and will send when the relay is reachable.
                </p>
              ) : (
                <p className="info-line" role="status">SOS relay: not sent to the relay yet.</p>
              )
            )}
            {emergencyCount > 0 ? (
              <p className="info-line" role="status">
                Emergency contacts: {emergencyCount} friend{emergencyCount === 1 ? '' : 's'} marked as your emergency contact will see this SOS and your live position through the relay while it is active, even if you paused sharing.
                {' '}If they are signed in and turned on notifications, they also get a Web Push alert.
              </p>
            ) : (
              <p className="info-line">
                Emergency contacts: none set. Sign in, open Friends and mark a friend as an emergency contact so the relay shares your SOS with them.
              </p>
            )}
            <dl className="sos-facts">
              <dt>Started</dt>
              <dd>{sosTimeText(active.createdAt)}</dd>
              <dt>Elapsed</dt>
              <dd>{elapsedText(now - active.createdAt)}</dd>
              <dt>Code expires</dt>
              <dd>
                {sosTimeText(expiresAt)} (
                {activeExpired ? 'expired' : `in ${remainingText(Math.min(expiresAt - now, SOS_TTL_HOURS * 3600 * 1000))}`}
                )
              </dd>
              <dt>Position</dt>
              <dd>
                {active.fix
                  ? <>{sosPositionText(active.fix)}{active.fix.acc != null ? ` (±${active.fix.acc} m)` : ''}</>
                  : geoText(active.geo)}
              </dd>
              <dt>Elevation</dt>
              <dd>{active.elevationM != null ? `about ${active.elevationM} m` : active.fix ? 'not known here' : '—'}</dd>
              <dt>Battery</dt>
              <dd>
                {active.batteryPct != null ? `${active.batteryPct}%` : 'not known on this browser'}
                {manualBatteryPct != null ? ' (preset)' : ''}
              </dd>
            </dl>
            <section className="safety-sec" aria-labelledby="active-battery-heading">
              <h3 className="safety-sec__title" id="active-battery-heading">Phone battery</h3>
              <p className="safety-sec__cap">A preset changes friend pings at once. The SOS code updates on the next location fix.</p>
              {batteryPresets}
            </section>
            {(active.geo === 'denied' || active.geo === 'unavailable' || active.geo === 'error') && !activeExpired && (
              <button ref={retryRef} className="btn btn--secondary btn--lg" type="button" onClick={retryLocation}>Try location again</button>
            )}

            <section className="safety-sec">
              <h3 className="safety-sec__title">What to do first</h3>
              <p className="safety-body-text">{cat.first}</p>
              {activeGuide && (
                <button
                  className="btn btn--secondary btn--lg"
                  type="button"
                  onClick={() => setView({ kind: 'card', id: activeGuide.id, backTo: 'sos' })}
                >
                  Open the {activeGuide.title} guide
                </button>
              )}
            </section>

            {signal ? (
              <>
                <div className="sos-code">
                  <span className="sos-code__main">
                    <span className="sos-code__label">Your SOS code</span>
                    <code className="sos-code__value">{code}</code>
                  </span>
                  <button
                    className="sos-copy"
                    type="button"
                    onClick={() => void copy(code, 'Copied the SOS code.')}
                    aria-label="Copy SOS code"
                  >
                    <CopyIcon size={18} />
                  </button>
                </div>
                <p className="sos-hint">
                  The code carries your position, elevation, battery and the 48-hour expiry. Share it only with people you
                  want to have your position.
                </p>
                {!activeExpired && (
                  <div className="safety-actions">
                    <button className="btn btn--primary btn--lg" type="button" onClick={() => void share()}>Share SOS message</button>
                    <button
                      className="btn btn--secondary btn--lg"
                      type="button"
                      onClick={() => void copy(message, 'Copied the SOS message.')}
                    >
                      Copy message
                    </button>
                  </div>
                )}
              </>
            ) : (
              !activeExpired && <p className="sos-hint">The SOS code and sharing start as soon as your position is known.</p>
            )}

            {!activeExpired && (
              <p className="sos-hint">
                Breadcrumbs kept on this device: {trailCount}. Position updates {sosIntervalLabel(intervalS)} while this screen
                is open in the foreground. The SOS code is relayed while you are online; the breadcrumbs stay on this device.
              </p>
            )}

            {endConfirm ? (
              <div className="safety-end">
                <p>End this SOS? The code stops working and the breadcrumbs on this device are deleted.</p>
                <div className="safety-end__row">
                  <button ref={keepRef} className="btn btn--secondary btn--sm" type="button" onClick={() => setEndConfirm(false)}>Keep SOS active</button>
                  <button className="btn btn--secondary btn--sm safety-end__yes" type="button" onClick={endActive}>End SOS</button>
                </div>
              </div>
            ) : (
              <button ref={endBtnRef} className="btn btn--ghost btn--sm safety-end-btn" type="button" onClick={() => setEndConfirm(true)}>End SOS</button>
            )}
          </>
        )}

        {view.kind === 'received' && rec && recCat && (
          <>
            <p className="sos-live">
              <span className="sos-live__dot" aria-hidden="true" />
              {recCat.label} · {recExpired ? 'expired' : `sent ${elapsedText(now - rec.createdAt)} ago`}
            </p>
            <p className="safety-warn" role={recExpired ? 'alert' : undefined}>
              {recExpired ? 'This code is older than 48 hours. Treat the position as a last known position. ' : ''}
              {recCat.first}
            </p>
            <dl className="sos-facts">
              <dt>Sent</dt>
              <dd>{sosTimeText(rec.createdAt)}</dd>
              <dt>Status</dt>
              <dd>{recExpired ? 'Expired (older than 48 hours)' : `Active for ${remainingText(sosExpiresAt(rec) - now)} more`}</dd>
              <dt>Position</dt>
              <dd>{sosPositionText(rec)}</dd>
              <dt>Elevation</dt>
              <dd>{rec.elevationM != null ? `about ${rec.elevationM} m` : 'not given'}</dd>
              <dt>Battery</dt>
              <dd>{rec.batteryPct != null ? `${rec.batteryPct}%` : 'not given'}</dd>
            </dl>
            <div className="sos-code">
              <span className="sos-code__main">
                <span className="sos-code__label">Position</span>
                <code className="sos-code__value">{sosPositionText(rec)}</code>
              </span>
              <button
                className="sos-copy"
                type="button"
                onClick={() => void copy(sosPositionText(rec), 'Copied the coordinates.')}
                aria-label="Copy coordinates"
              >
                <CopyIcon size={18} />
              </button>
            </div>
            <p className="sos-hint">
              This code was made on the sender&apos;s device and sent to you. Koro Maps did not send it and cannot confirm
              the sender is still there.
            </p>
            <div className="safety-actions">
              <button
                className="btn btn--primary btn--lg"
                type="button"
                onClick={() => void copy(sosPositionText(rec), 'Copied the coordinates.')}
              >
                Copy coordinates
              </button>
              {recGuide && (
                <button
                  className="btn btn--secondary btn--lg"
                  type="button"
                  onClick={() => setView({ kind: 'card', id: recGuide.id, backTo: 'received' })}
                >
                  Open the {recGuide.title} guide
                </button>
              )}
            </div>
            <button
              className="btn btn--ghost btn--sm safety-end-btn"
              type="button"
              onClick={() => { setReceived(null); setView({ kind: 'home' }); }}
            >
              Close this SOS
            </button>
          </>
        )}

        {view.kind === 'guide' && (
          <>
            <p className="safety-sec__cap">
              Every card is stored in the app and opens with no signal. {GUIDE_CARDS.length} cards in {GUIDE_CATEGORIES.length} topics.
            </p>
            <div className="guide-list">
              {GUIDE_CATEGORIES.map((c) => (
                <button key={c.id} className="guide-row" type="button" onClick={() => setView({ kind: 'guide-cat', cat: c.id })}>
                  <span className="guide-row__icon" aria-hidden="true"><CategoryIcon id={c.id} /></span>
                  <span className="guide-row__text">
                    <b>{c.title}</b>
                    <small>{c.blurb}</small>
                  </span>
                  <span className="guide-row__go" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
            {bookmarks.length > 0 && (
              <section className="safety-sec" aria-labelledby="saved-heading">
                <h3 className="safety-sec__title" id="saved-heading">Saved cards ({bookmarks.length})</h3>
                <div className="guide-list">
                  {bookmarks.map((id) => {
                    const saved = guideCard(id);
                    if (!saved) return null;
                    return (
                      <button key={id} className="guide-row" type="button" onClick={() => setView({ kind: 'card', id, backTo: 'guide' })}>
                        <span className="guide-row__icon" aria-hidden="true"><CheckIcon size={18} /></span>
                        <span className="guide-row__text">
                          <b>{saved.title}</b>
                          <small>{GUIDE_CATEGORIES.find((c) => c.id === saved.category)?.title}</small>
                        </span>
                        <span className="guide-row__go" aria-hidden="true">›</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            <p className="guide-note">A guide only. It does not replace first-aid training. In an emergency, call 000.</p>
          </>
        )}

        {view.kind === 'guide-cat' && guideCat && (
          <>
            <p className="safety-sec__cap">{guideCat.blurb}</p>
            <div className="guide-list">
              {guideCardsFor(guideCat.id).map((c) => (
                <button
                  key={c.id}
                  className="guide-row"
                  type="button"
                  onClick={() => setView({ kind: 'card', id: c.id, backTo: guideCat.id })}
                >
                  <span className="guide-row__text">
                    <b>{c.title}</b>
                    <small>{c.summary}</small>
                  </span>
                  <span className="guide-row__go" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
            <p className="guide-note">A guide only. It does not replace first-aid training. In an emergency, call 000.</p>
          </>
        )}

        {view.kind === 'card' && card && (
          <article className="guide-card">
            <p className="guide-card__summary">{card.summary}</p>
            <ol className="guide-steps">
              {card.steps.map((step, i) => <li key={i}>{step}</li>)}
            </ol>
            {card.donts && card.donts.length > 0 && (
              <div className="guide-donts">
                <h3>Do not</h3>
                <ul>
                  {card.donts.map((d, i) => <li key={i}>{d}</li>)}
                </ul>
              </div>
            )}
            {card.more && <p className="guide-more">{card.more}</p>}
            <p className="guide-note">A guide only. It does not replace first-aid training. In an emergency, call 000.</p>
            <div className="guide-card__actions">
              {card.sos != null && !active && (
                <button className="btn btn--primary btn--lg" type="button" onClick={() => startFromCard(card.sos as SosCategoryId)}>
                  Start {sosCategory(card.sos).label} SOS
                </button>
              )}
              <button
                className="btn btn--secondary btn--lg"
                type="button"
                aria-pressed={bookmarks.includes(card.id)}
                onClick={() => toggleSaved(card.id)}
              >
                {bookmarks.includes(card.id) ? 'Saved' : 'Save card'}
              </button>
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
