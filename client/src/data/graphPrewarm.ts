/**
 * Background road/trail graph pre-warming for the map screen.
 *
 * The state-wide highway fixture is a 12 MB gzip file that expands to a 94 MB
 * GeoJSON file. Parsing it and building the car and active-travel routing graphs
 * blocks the main thread for several seconds on the first long route. This module
 * starts a module Web Worker after the map loads. The worker fetches the fixtures,
 * builds both graphs off the main thread and keeps them there, so the first route
 * is only a small message round trip. If a worker is unavailable or fails, callers
 * fall back to the existing main-thread builders in MapScreen.
 */
import type { LngLat } from './geo.ts';
import type { RoadFeature, RouteOptions, RouteResult } from './network.ts';
import type { FastRouteOptions } from './fastgraph.ts';

export type PrewarmUrls = {
  /** CBD street fixture: the same base layer the main-thread builders use. */
  cbdUrl: string;
  /** 12 MB gzip road fixture, preferred. */
  highwaysGzUrl: string;
  /** Uncompressed road fixture, fallback when gzip decompression is unavailable. */
  highwaysUrl: string;
  /** State-wide trail and connector-road fixture. */
  trailsUrl: string;
};

export type WorkerCarOptions = Pick<RouteOptions, 'profile' | 'freewayPenalty' | 'scenic' | 'preferMain' | 'avoid'>;
export type WorkerActiveOptions = Pick<FastRouteOptions, 'profile' | 'fixedSpeedKph'>;

export type WorkerRequest =
  | { type: 'prewarm'; urls: PrewarmUrls }
  | { type: 'route-car'; id: number; from: LngLat; via: LngLat[]; to: LngLat; options: WorkerCarOptions }
  | { type: 'route-active'; id: number; from: LngLat; via: LngLat[]; to: LngLat; options: WorkerActiveOptions };

export type WorkerReply =
  | { type: 'highways'; features: RoadFeature[] }
  | { type: 'status'; stage: 'car-ready' | 'active-ready' }
  | { type: 'prewarm-error'; stage: 'car' | 'active'; error: string }
  | { type: 'route-result'; id: number; result: RouteResult | null }
  | { type: 'route-error'; id: number; error: string };

type ClientHandlers = {
  /** The motorway and primary features the map's highway layer draws. */
  onHighways?: (features: RoadFeature[]) => void;
  /** The worker failed and was stopped; later calls fall back to the main thread. */
  onError?: (message: string) => void;
};

/** Long enough for a slow phone to finish building the graphs before falling back. */
const ROUTE_TIMEOUT_MS = 90_000;

export class GraphWorkerClient {
  private worker: Worker | null = null;
  private started = false;
  private disposed = false;
  private failed = false;
  private nextId = 1;
  private pending = new Map<number, {
    resolve: (result: RouteResult | null) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();

  constructor(private urls: PrewarmUrls, private handlers: ClientHandlers = {}) {}

  /** Starts fetching and building the graphs in the background. Idempotent. */
  start(): void {
    if (this.started || this.disposed || this.failed) return;
    if (typeof Worker === 'undefined') {
      this.failed = true;
      return;
    }
    this.started = true;
    try {
      const worker = new Worker(new URL('../workers/graphPrewarm.ts', import.meta.url), {
        type: 'module',
        name: 'koro-graph-prewarm',
      });
      this.worker = worker;
      worker.onmessage = (event: MessageEvent<WorkerReply>) => this.onMessage(event.data);
      worker.onerror = (event) => {
        event.preventDefault?.();
        this.fail('The background map graph worker stopped.');
      };
      worker.onmessageerror = () => this.fail('The background map graph worker sent an unreadable message.');
      worker.postMessage({ type: 'prewarm', urls: this.urls } satisfies WorkerRequest);
    } catch {
      this.fail('This browser could not start the background map graph worker.');
    }
  }

  /**
   * Routes a long car trip in the worker. The elevation callback is a function and
   * cannot cross to the worker: callers keep scenic routes with terrain on the main
   * thread and fall back there when this rejects.
   */
  routeCar(from: LngLat, via: LngLat[], to: LngLat, options: RouteOptions): Promise<RouteResult | null> {
    if (options.elevation) return Promise.reject(new Error('elevation routing stays on the main thread'));
    const { profile, freewayPenalty, scenic, preferMain, avoid } = options;
    return this.request({ type: 'route-car', from, via, to, options: { profile, freewayPenalty, scenic, preferMain, avoid } });
  }

  /** Routes a bike or walk trip in the worker after the trail graph is ready. */
  routeActive(from: LngLat, via: LngLat[], to: LngLat, options: WorkerActiveOptions): Promise<RouteResult | null> {
    const { profile, fixedSpeedKph } = options;
    return this.request({ type: 'route-active', from, via, to, options: { profile, fixedSpeedKph } });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rejectPending(new Error('The map graph worker was stopped.'));
    this.worker?.terminate();
    this.worker = null;
  }

  private request(message: Omit<Extract<WorkerRequest, { type: 'route-car' | 'route-active' }>, 'id'>): Promise<RouteResult | null> {
    if (this.disposed || this.failed) return Promise.reject(new Error('The background map graph worker is not available.'));
    this.start();
    const worker = this.worker;
    if (!worker) return Promise.reject(new Error('The background map graph worker is not available.'));
    const id = this.nextId++;
    const full = { ...message, id } as WorkerRequest;
    return new Promise<RouteResult | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.fail('The background map graph worker took too long.');
      }, ROUTE_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      try {
        worker.postMessage(full);
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error('The background map graph worker could not take the route.'));
      }
    });
  }

  private onMessage(reply: WorkerReply): void {
    if (this.disposed) return;
    if (reply.type === 'highways') {
      this.handlers.onHighways?.(reply.features);
      return;
    }
    if (reply.type === 'status') return;
    if (reply.type === 'prewarm-error') {
      // A car graph failure makes the worker useless for routing; an active-graph
      // failure only sends active routes back to the main thread.
      if (reply.stage === 'car') this.fail(reply.error);
      return;
    }
    const row = this.pending.get(reply.id);
    if (!row) return;
    this.pending.delete(reply.id);
    clearTimeout(row.timer);
    if (reply.type === 'route-result') row.resolve(reply.result);
    else row.reject(new Error(reply.error || 'The background map graph worker could not plan that route.'));
  }

  private fail(message: string): void {
    if (this.failed || this.disposed) return;
    this.failed = true;
    this.rejectPending(new Error(message));
    this.worker?.terminate();
    this.worker = null;
    this.handlers.onError?.(message);
  }

  private rejectPending(error: Error): void {
    for (const row of this.pending.values()) {
      clearTimeout(row.timer);
      row.reject(error);
    }
    this.pending.clear();
  }
}
