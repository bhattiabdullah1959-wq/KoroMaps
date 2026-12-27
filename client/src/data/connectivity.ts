/**
 * Relay link check and outgoing queue. A browser cannot switch between Wi-Fi and
 * mobile data, so the web app does the parts it can: it measures how long the
 * relay takes to answer, calls the link weak when answers are slow, and keeps
 * failed outgoing messages in a small queue that is sent again when the relay
 * answers. On the web the switch itself is the phone's job.
 */
import { appUrl } from './base.ts';

export const OUTBOX_KEY = 'michi.outbox.v1';
export const PROBE_TIMEOUT_MS = 4000;
/** Answers slower than this make the link "weak". */
export const WEAK_MS = 800;

export type OutboxItem = {
  id: string;
  /** Short name for the screen: 'friend-ping', 'sos-upload', etc. */
  kind: string;
  path: string;
  body: Record<string, unknown>;
  at: number;
};

export type LinkQuality = 'good' | 'weak' | 'offline' | 'unknown';

export type LinkState = { quality: LinkQuality; ms: number | null; at: number | null; queued: number };

export function linkQuality(ok: boolean, ms: number | null): LinkQuality {
  if (!ok || ms == null) return 'offline';
  return ms > WEAK_MS ? 'weak' : 'good';
}

/** Times one GET to the relay health check. Never throws. */
export async function probeRelay(
  fetchImpl: typeof fetch = fetch,
  url = appUrl('/api/health'),
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<{ ok: boolean; ms: number | null }> {
  const t0 = Date.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: stop.signal, cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return { ok: false, ms: null };
    await res.json().catch(() => null);
    return { ok: true, ms: Date.now() - t0 };
  } catch {
    return { ok: false, ms: null };
  } finally {
    clearTimeout(timer);
  }
}

export function readOutbox(): OutboxItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((it): it is OutboxItem =>
      !!it && typeof it.id === 'string' && typeof it.kind === 'string' && typeof it.path === 'string'
      && typeof it.at === 'number' && it.body && typeof it.body === 'object');
  } catch {
    return [];
  }
}

function writeOutbox(items: OutboxItem[]): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items.slice(-100)));
  } catch {
    // Private mode or full storage: the queue is best effort.
  }
}

/** Adds a message to the outgoing queue. The same path and body already queued is not added twice. */
export function enqueueOutbox(item: { kind: string; path: string; body: Record<string, unknown> }, now = Date.now()): OutboxItem {
  const items = readOutbox();
  const same = items.find((it) => it.path === item.path && JSON.stringify(it.body) === JSON.stringify(item.body));
  if (same) return same;
  const next: OutboxItem = { ...item, id: `o${Math.random().toString(36).slice(2, 10)}${now.toString(36)}`, at: now };
  items.push(next);
  writeOutbox(items);
  return next;
}

export function outboxCount(): number {
  return readOutbox().length;
}

/**
 * Removes queued messages that match the test (for example friend messages left by an
 * account that signed out), so they are never sent under another account. Returns how
 * many were removed.
 */
export function dropOutbox(drop: (item: OutboxItem) => boolean): number {
  const items = readOutbox();
  const keep = items.filter((it) => !drop(it));
  if (keep.length !== items.length) writeOutbox(keep);
  return items.length - keep.length;
}

/**
 * Sends queued messages in order. Anything that reaches the relay (2xx or 4xx) leaves
 * the queue; network errors and 5xx replies keep the message for the next try.
 */
export async function flushOutbox(fetchImpl: typeof fetch = fetch): Promise<{ sent: number; left: number }> {
  const items = readOutbox();
  if (items.length === 0) return { sent: 0, left: 0 };
  const keep: OutboxItem[] = [];
  let sent = 0;
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    try {
      const res = await fetchImpl(appUrl(it.path), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(it.body),
      });
      if (res.status >= 500 || res.status === 408 || res.status === 429) {
        keep.push(it, ...items.slice(i + 1));
        break;
      }
      sent += 1;
    } catch {
      keep.push(it, ...items.slice(i + 1));
      break;
    }
  }
  writeOutbox(keep);
  return { sent, left: keep.length };
}

/** Posts now, or queues the message when offline or the relay cannot be reached. */
export async function postOrQueue(
  kind: string,
  path: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; queued: boolean; error: string; status?: number }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOutbox({ kind, path, body });
    return { ok: false, queued: true, error: 'You are offline. Saved and will send when the connection returns.' };
  }
  try {
    const res = await fetchImpl(appUrl(path), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
    if (res.ok) return { ok: true, data };
    if (res.status >= 500) {
      enqueueOutbox({ kind, path, body });
      return { ok: false, queued: true, error: 'The relay did not answer. Saved and will try again.', status: res.status };
    }
    return { ok: false, queued: false, error: typeof data.error === 'string' ? data.error : 'The relay refused that. Try again.', status: res.status };
  } catch {
    enqueueOutbox({ kind, path, body });
    return { ok: false, queued: true, error: 'Cannot reach the relay. Saved and will send when the connection returns.' };
  }
}
