/** Home and Work, saved once on this device and reused as one-tap destinations. */
import type { Destination } from './streets.ts';

export type SavedPlaces = {
  home: Destination | null;
  work: Destination | null;
};

export const SAVED_PLACES_KEY = 'michi.places.v1';

const KINDS = new Set(['street', 'town', 'trail', 'address', 'poi', 'pin']);

function isDestination(value: unknown): value is Destination {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  return (
    typeof d.id === 'string' &&
    typeof d.name === 'string' &&
    d.name.length > 0 &&
    typeof d.kind === 'string' &&
    KINDS.has(d.kind) &&
    typeof d.klass === 'string' &&
    typeof d.lng === 'number' &&
    Number.isFinite(d.lng) &&
    Math.abs(d.lng) <= 180 &&
    typeof d.lat === 'number' &&
    Number.isFinite(d.lat) &&
    Math.abs(d.lat) <= 90
  );
}

function emptyPlaces(): SavedPlaces {
  return { home: null, work: null };
}

/** Reads a stored saved-places object strictly; returns null when any part is malformed. */
export function parsePlacesValue(value: unknown): SavedPlaces | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as { home?: unknown; work?: unknown };
  if (!('home' in parsed) || !('work' in parsed)) return null;
  if (parsed.home !== null && !isDestination(parsed.home)) return null;
  if (parsed.work !== null && !isDestination(parsed.work)) return null;
  return {
    home: parsed.home === null ? null : (parsed.home as SavedPlaces['home']),
    work: parsed.work === null ? null : (parsed.work as SavedPlaces['work']),
  };
}

/** Reads saved Home and Work from stored JSON; anything malformed is dropped. */
export function parsePlaces(json: string | null): SavedPlaces {
  if (!json) return emptyPlaces();
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return emptyPlaces();
    return {
      home: isDestination(parsed.home) ? parsed.home : null,
      work: isDestination(parsed.work) ? parsed.work : null,
    };
  } catch {
    return emptyPlaces();
  }
}

function serializePlaces(places: SavedPlaces): string {
  return JSON.stringify({ home: places.home, work: places.work });
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadPlaces(store: Store | null = typeof localStorage === 'undefined' ? null : localStorage): SavedPlaces {
  if (!store) return emptyPlaces();
  try {
    return parsePlaces(store.getItem(SAVED_PLACES_KEY));
  } catch {
    return emptyPlaces();
  }
}

export function savePlaces(places: SavedPlaces, store: Store | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  if (!store) return;
  try {
    store.setItem(SAVED_PLACES_KEY, serializePlaces(places));
  } catch {
    // Storage full or blocked; the chips keep working for this visit.
  }
}
