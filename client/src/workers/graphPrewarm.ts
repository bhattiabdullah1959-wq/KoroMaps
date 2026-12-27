/**
 * Module Web Worker for GraphWorkerClient. It fetches the CBD, highway and trail
 * fixtures, builds the car Graph and the compact active-travel FastGraph away from
 * the page's main thread, and answers route requests against those graphs.
 *
 * Unlike the main-thread MapScreen loader this fetch runs from a dedicated worker,
 * so it is not intercepted by the service worker. A failure rejects the pending
 * request and MapScreen falls back to the existing cached main-thread path.
 */
import { buildGraph, routeVia, type Graph, type RoadFeature } from '../data/network.ts';
import {
  buildFastGraph, releaseFeatures, routeFastVia, type FastGraph,
} from '../data/fastgraph.ts';
import { decodeTrails, type TrailFile } from '../data/trails.ts';
import type { PrewarmUrls, WorkerReply, WorkerRequest } from '../data/graphPrewarm.ts';

type WorkerScope = {
  postMessage: (message: WorkerReply) => void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};
const ctx = self as unknown as WorkerScope;

type GeoJsonFeatures = { features: RoadFeature[] };
type CarState = { graph: Graph; cbd: RoadFeature[]; highways: RoadFeature[] };

let carStatePromise: Promise<CarState> | null = null;
let activeGraphPromise: Promise<FastGraph> | null = null;

function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as { cause?: unknown }).cause;
  return cause instanceof Error ? `${err.message}: ${cause.message}` : err.message;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`map fixture ${res.status}: ${url}`);
  return await res.json() as T;
}

/** The 12 MB gzip road file, with the raw file as fallback when needed. */
async function loadHighways(urls: PrewarmUrls): Promise<GeoJsonFeatures> {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const res = await fetch(urls.highwaysGzUrl);
      if (res.ok && res.body) {
        const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
        return await new Response(stream).json() as GeoJsonFeatures;
      }
    } catch {
      // Fall through to the uncompressed fixture, like the main-thread loader.
    }
  }
  return fetchJson<GeoJsonFeatures>(urls.highwaysUrl);
}

function startPrewarm(urls: PrewarmUrls): void {
  if (carStatePromise) return;

  carStatePromise = (async () => {
    const [cbd, highways] = await Promise.all([
      fetchJson<GeoJsonFeatures>(urls.cbdUrl),
      loadHighways(urls),
    ]);
    // Same feature order as MapScreen.ensureFullGraph, so routes match exactly.
    const graph = buildGraph([...cbd.features, ...highways.features], { twoWay: true });
    const major = highways.features.filter((f) =>
      f.properties?.class === 'primary' || f.properties?.class === 'motorway');
    // The map's highway layer only needs the motorway and primary ways; send those
    // once, then keep the full fixture only until the trail graph is built.
    ctx.postMessage({ type: 'highways', features: major });
    ctx.postMessage({ type: 'status', stage: 'car-ready' });
    return { graph, cbd: cbd.features, highways: highways.features };
  })();

  // Start the trail graph as soon as the car graph is ready. The promise exists
  // synchronously so an early walk or bike route waits for it instead of falling back.
  activeGraphPromise = carStatePromise.then(async (state) => {
    try {
      const trailFile = await fetchJson<TrailFile>(urls.trailsUrl);
      const trails = decodeTrails(trailFile);
      // Same feature order as MapScreen.ensureActiveGraph.
      const active = buildFastGraph(
        [...state.cbd, ...state.highways, ...trails.features],
        { twoWay: true },
      );
      releaseFeatures(trails.features);
      // The compact graph copied what it needs; let the huge feature lists go.
      releaseFeatures(state.cbd);
      releaseFeatures(state.highways);
      ctx.postMessage({ type: 'status', stage: 'active-ready' });
      return active;
    } catch (err) {
      ctx.postMessage({ type: 'prewarm-error', stage: 'active', error: errorText(err) });
      throw err;
    }
  });

  carStatePromise.catch((err) => {
    ctx.postMessage({ type: 'prewarm-error', stage: 'car', error: errorText(err) });
  });
  activeGraphPromise.catch(() => {});
}

async function handleRoute(msg: Extract<WorkerRequest, { type: 'route-car' | 'route-active' }>): Promise<void> {
  try {
    if (!carStatePromise) throw new Error('The map graph prewarm has not started.');
    if (msg.type === 'route-car') {
      const state = await carStatePromise;
      const result = routeVia(state.graph, msg.from, msg.via, msg.to, {
        profile: 'car',
        freewayPenalty: msg.options.freewayPenalty,
        scenic: msg.options.scenic,
        preferMain: msg.options.preferMain,
        avoid: msg.options.avoid,
      });
      ctx.postMessage({ type: 'route-result', id: msg.id, result });
      return;
    }
    if (!activeGraphPromise) throw new Error('The trail graph is not ready.');
    const active = await activeGraphPromise;
    const result = routeFastVia(active, msg.from, msg.via, msg.to, msg.options);
    ctx.postMessage({ type: 'route-result', id: msg.id, result });
  } catch (err) {
    ctx.postMessage({ type: 'route-error', id: msg.id, error: errorText(err) });
  }
}

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'prewarm') {
    startPrewarm(msg.urls);
    return;
  }
  if (msg.type === 'route-car' || msg.type === 'route-active') {
    void handleRoute(msg);
  }
};
