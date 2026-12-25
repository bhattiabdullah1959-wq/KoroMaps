import { useEffect, useRef, useState } from 'react';
import { appUrl } from './data/base';
import { encodeSos, isSosExpired } from './data/sos';
import { readActiveSos } from './data/sosStore';
import {
  flushOutbox, linkQuality, outboxCount, postOrQueue, probeRelay, type LinkState,
} from './data/connectivity';

/** Codes other phones handed us on the relay; kept on this device so we can pass them on again. */
export const SOS_MULE_KEY = 'michi.sos.mule.v1';
const MULE_TTL_MS = 48 * 60 * 60_000;
const MAX_MULE = 50;
const WORK_MS = 15_000;

type MuleRow = { code: string; at: number };

export type SosRelayInfo = {
  /** When this phone last uploaded the active SOS code to the relay (epoch ms), or null. */
  relayedAt: number | null;
  /** True while the active SOS code is waiting in the outgoing queue. */
  queued: boolean;
  /** Other SOS codes this phone has received and passed on. */
  carried: number;
  /** How many SOS codes are on the relay inbox right now. */
  inboxCount: number;
  link: LinkState;
};

function readMule(): MuleRow[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SOS_MULE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const t = Date.now();
    return raw.filter((r): r is MuleRow =>
      !!r && typeof r.code === 'string' && r.code.startsWith('K1.') && typeof r.at === 'number' && t - r.at < MULE_TTL_MS).slice(-MAX_MULE);
  } catch {
    return [];
  }
}

function writeMule(rows: MuleRow[]): void {
  try {
    localStorage.setItem(SOS_MULE_KEY, JSON.stringify(rows.slice(-MAX_MULE)));
  } catch {
    // Best effort: the relay still keeps its own copy.
  }
}

export function readMuleCodes(): string[] {
  return readMule().map((r) => r.code);
}

/**
 * Puts this phone's active SOS code on the relay board while online (or in the
 * outgoing queue while offline), picks up SOS codes from other phones, keeps them
 * on this device, and uploads them again as a data mule (for example after the
 * relay restarts and its RAM-only board is empty). Also checks relay latency.
 */
export function useSosRelay(offline: boolean, sosActive: boolean): SosRelayInfo {
  const [relayedAt, setRelayedAt] = useState<number | null>(null);
  const [queued, setQueued] = useState(false);
  const [inboxCount, setInboxCount] = useState(0);
  const [carried, setCarried] = useState(0);
  const [link, setLink] = useState<LinkState>({ quality: 'unknown', ms: null, at: null, queued: 0 });
  const uploadedRef = useRef<string | null>(null);
  const muleSentRef = useRef<Set<string>>(new Set());
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    if (offline) {
      setLink({ quality: 'offline', ms: null, at: Date.now(), queued: outboxCount() });
      setQueued(outboxCount() > 0);
      return;
    }
    let retry: ReturnType<typeof setTimeout> | null = null;
    const work = async () => {
      await flushOutbox();
      const active = readActiveSos();
      // The sheet has started an SOS but its first position fix (and stored code) is
      // not ready yet: look again shortly instead of waiting for the 15 s round.
      if (!active && sosActive && aliveRef.current) {
        retry = setTimeout(() => { void work(); }, 700);
      }
      const activeKey = active && !isSosExpired(active) ? `${active.createdAt}:${active.category}` : null;
      let ownCode: string | null = null;
      if (active && activeKey) {
        try { ownCode = encodeSos(active); } catch { ownCode = null; }
      }
      if (!ownCode || !activeKey) {
        uploadedRef.current = null;
        if (aliveRef.current) { setRelayedAt(null); setQueued(false); }
      } else if (uploadedRef.current !== activeKey) {
        // Upload once per SOS. The code changes as the fix and battery update, so a
        // new code string alone does not mean a new SOS.
        const res = await postOrQueue('sos-upload', '/api/sos/upload', { code: ownCode, via: 'self' });
        if (res.ok) {
          uploadedRef.current = activeKey;
          if (aliveRef.current) { setRelayedAt(Date.now()); setQueued(false); }
        } else if (res.queued) {
          if (aliveRef.current) setQueued(true);
        }
      }

      // Pick up codes from other phones and keep them on this device.
      try {
        const res = await fetch(appUrl('/api/sos/inbox?since=0'), { credentials: 'same-origin', cache: 'no-store' });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; codes?: { code: string; at: number }[] } | null;
        if (res.ok && data && Array.isArray(data.codes)) {
          const mule = readMule();
          const known = new Set(mule.map((m) => m.code));
          let changed = false;
          for (const row of data.codes) {
            if (typeof row?.code !== 'string' || !row.code.startsWith('K1.')) continue;
            if (row.code === ownCode) continue;
            if (!known.has(row.code)) {
              known.add(row.code);
              mule.push({ code: row.code, at: Date.now() });
              changed = true;
            }
          }
          writeMule(mule);
          if (aliveRef.current) {
            setInboxCount(data.codes.filter((r) => r.code !== ownCode).length);
          }
          // Pass on codes this phone has not sent in this session, for example after a relay restart.
          let passed = 0;
          for (const code of readMuleCodes()) {
            if (code === ownCode || muleSentRef.current.has(code)) continue;
            const out = await postOrQueue('sos-mule', '/api/sos/upload', { code, via: 'mule' });
            if (out.ok) {
              muleSentRef.current.add(code);
              passed += 1;
            } else {
              break; // offline again: try on the next round
            }
          }
          if (aliveRef.current) {
            if (changed || passed > 0) setCarried((n) => n + passed);
          }
        }
      } catch {
        // The relay is unreachable right now; the next round tries again.
      }

      const probe = await probeRelay();
      if (aliveRef.current) {
        setLink({ quality: linkQuality(probe.ok, probe.ms), ms: probe.ms, at: Date.now(), queued: outboxCount() });
        setQueued((q) => q || outboxCount() > 0);
      }
    };
    void work();
    const id = setInterval(() => { void work(); }, WORK_MS);
    const onOnline = () => { void work(); };
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(id);
      if (retry) clearTimeout(retry);
      window.removeEventListener('online', onOnline);
    };
  }, [offline, sosActive]);

  return { relayedAt, queued, carried, inboxCount, link };
}
