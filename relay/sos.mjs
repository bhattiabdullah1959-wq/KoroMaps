/**
 * SOS relay board for a self-hosted Koro Maps relay. Built-ins only, memory only:
 * an SOS code uploaded by one phone is kept in RAM for 48 hours and handed to
 * other phones that ask. Phones keep the codes they receive and upload them again
 * after a reconnect ("data mule"). No SOS code is ever written to disk.
 *
 *   POST /api/sos/upload  { code, via? }   put a K1 SOS code on the board
 *   GET  /api/sos/inbox?since=             codes newer than `since` (epoch ms), newest first, up to 500
 *
 * Only the compact code (K1.<base64url>, about 27 characters) is accepted. The
 * relay never calls emergency services. When a signed-in phone uploads its own
 * SOS (`via: 'self'`), the server's `onUpload` hook can push an alert to the
 * friends that phone marked as emergency contacts.
 */
const MAX_BODY = 4 * 1024;
const CODE_RE = /^K1\.[A-Za-z0-9_-]{10,64}$/;
const MAX_CODES = 500;
const TTL_MS = 48 * 60 * 60_000;

export function createSosRelay({ now = () => Date.now(), onUpload = null } = {}) {
  /** code -> { code, at, via, carries } */
  const codes = new Map();

  function prune() {
    const t = now();
    for (const [code, row] of codes) if (t - row.at > TTL_MS) codes.delete(code);
    if (codes.size > MAX_CODES) {
      const oldest = [...codes.values()].sort((a, b) => a.at - b.at);
      for (const row of oldest.slice(0, codes.size - MAX_CODES)) codes.delete(row.code);
    }
  }

  const sendJson = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  function readJson(req) {
    return new Promise((resolve) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          req.destroy();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          resolve(parsed && typeof parsed === 'object' ? parsed : null);
        } catch {
          resolve(null);
        }
      });
      req.on('error', () => resolve(null));
    });
  }

  async function handle(req, res, url) {
    prune();
    const parts = url.pathname.split('/').filter(Boolean); // api / sos / :action
    const action = parts[2] ?? '';
    if (parts.length !== 3) return sendJson(res, 404, { error: 'not found' });

    if (req.method === 'GET' && action === 'inbox') {
      const sinceRaw = Number(url.searchParams.get('since'));
      const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? sinceRaw : 0;
      const rows = [...codes.values()]
        .filter((row) => row.at > since)
        .sort((a, b) => b.at - a.at)
        .slice(0, MAX_CODES)
        .map((row) => ({ code: row.code, at: row.at, via: row.via }));
      return sendJson(res, 200, { ok: true, codes: rows, total: codes.size, serverTime: now() });
    }

    if (req.method === 'POST' && action === 'upload') {
      const body = await readJson(req);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!CODE_RE.test(code)) return sendJson(res, 400, { error: 'That is not a Koro Maps SOS code.' });
      const via = body.via === 'mule' ? 'mule' : 'self';
      const existing = codes.get(code);
      if (existing) {
        if (via === 'mule') existing.carries += 1;
        if (via === 'self' && onUpload) {
          try {
            const pending = onUpload({ code, at: existing.at, via, known: true, req });
            if (pending && typeof pending.catch === 'function') pending.catch(() => {});
          } catch {
            // The SOS is still on the board when a notification hook fails.
          }
        }
        return sendJson(res, 200, { ok: true, known: true, total: codes.size, at: existing.at });
      }
      const at = now();
      codes.set(code, { code, at, via, carries: 0 });
      if (via === 'self' && onUpload) {
        try {
          const pending = onUpload({ code, at, via, known: false, req });
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch {
          // The SOS is still on the board when a notification hook fails.
        }
      }
      return sendJson(res, 200, { ok: true, known: false, total: codes.size, at });
    }

    return sendJson(res, 404, { error: 'not found' });
  }

  return { handle, count: () => codes.size };
}
