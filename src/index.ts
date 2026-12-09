export type ConsentState = "granted" | "denied";

export interface HardalOptions {
  /** Your first-party tracking URL from Hardal Setup, e.g. https://analytics.example.com */
  host: string;
  tenantId: string;
  sourceId: string;
  /** Send page_view, scroll and outbound link click events automatically. Default true. */
  autoTrack?: boolean;
  /** Send a page_view on client-side route changes. Default true. */
  spa?: boolean;
  /** Consent state to start with. Leave unset to use the source's default. */
  consent?: ConsentState;
  /** Other domains of the same site; links to them are not outbound clicks. */
  internalDomains?: string[];
  /** Nonce for a Content Security Policy that requires one on scripts. */
  nonce?: string;
}

export interface TrackerResponse {
  success: boolean;
  data?: Record<string, unknown>;
  error?: { code: string; message: string; details?: unknown };
  timestamp: string;
  path?: string;
}

type EventData = Record<string, unknown>;

interface Tracker {
  track(eventName: string, data?: EventData): Promise<TrackerResponse>;
  pageview(url?: string, data?: EventData): Promise<TrackerResponse>;
  identify(idOrData: string | number | EventData, data?: EventData): Promise<TrackerResponse>;
  consent(state: ConsentState): Promise<TrackerResponse>;
  consentStatus(): TrackerResponse;
}

type QueuedMethod = Exclude<keyof Tracker, "consentStatus">;

interface QueuedCall {
  method: QueuedMethod;
  args: unknown[];
  resolve(response: TrackerResponse): void;
}

declare global {
  interface Window {
    hrd?: Partial<Tracker>;
  }
}

// How long to wait for a tracker tag that was already on the page. It may have
// failed or finished before init() could listen for its events.
const EXISTING_TAG_WAIT_MS = 10_000;

let queue: QueuedCall[] = [];
let started = false;
let loadError: TrackerResponse | null = null;

function errorResponse(code: string, message: string): TrackerResponse {
  return { success: false, error: { code, message }, timestamp: new Date().toISOString() };
}

function isBrowser() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function readyTracker(): Tracker | null {
  const hrd = isBrowser() ? window.hrd : undefined;
  return hrd && typeof hrd.track === "function" ? (hrd as Tracker) : null;
}

function flush() {
  const tracker = readyTracker();
  if (!tracker && !loadError) {
    // tracker.js loaded but did not start, e.g. a missing tenantId or sourceId.
    loadError = errorResponse("TRACKER_NOT_LOADED", "Hardal tracker did not start; check host, tenantId and sourceId");
  }
  const calls = queue;
  queue = [];

  for (const call of calls) {
    if (!tracker) {
      call.resolve(loadError as TrackerResponse);
      continue;
    }
    const failed = () => call.resolve(errorResponse("TRACKER_ERROR", "Hardal tracker call failed"));
    try {
      const run = tracker[call.method] as (...args: unknown[]) => Promise<TrackerResponse>;
      Promise.resolve(run(...call.args)).then(call.resolve, failed);
    } catch {
      failed();
    }
  }
}

function fail(code: string, message: string) {
  loadError = errorResponse(code, message);
  flush();
}

function call(method: QueuedMethod, args: unknown[]): Promise<TrackerResponse> {
  if (!isBrowser()) {
    return Promise.resolve(errorResponse("NOT_IN_BROWSER", "Hardal runs only in the browser"));
  }
  const tracker = readyTracker();
  if (tracker && queue.length === 0) {
    return (tracker[method] as (...a: unknown[]) => Promise<TrackerResponse>)(...args);
  }
  if (loadError) {
    return Promise.resolve(loadError);
  }

  return new Promise((resolve) => {
    queue.push({ method, args, resolve });
  });
}

function existingTrackerScript(): HTMLScriptElement | null {
  return document.querySelector<HTMLScriptElement>('script[src$="/tracker.js"][data-source-id]');
}

/**
 * Loads tracker.js from your tracking host. Calls made before it loads are kept
 * and sent in order once it is ready. Does nothing on the server, and only the
 * first call has an effect.
 */
export function init(options: HardalOptions): void {
  if (!isBrowser() || started) {
    return;
  }
  started = true;

  if (readyTracker()) {
    flush();
    return;
  }

  const existing = existingTrackerScript();
  if (existing) {
    existing.addEventListener("load", flush);
    existing.addEventListener("error", () => fail("TRACKER_LOAD_FAILED", "Hardal tracker script failed to load"));
    window.setTimeout(() => {
      if (readyTracker()) {
        flush();
      } else if (!loadError) {
        fail("TRACKER_LOAD_FAILED", "Hardal tracker script on the page did not start");
      }
    }, EXISTING_TAG_WAIT_MS);
    return;
  }

  let host: string;
  try {
    host = new URL(options.host).origin;
  } catch {
    console.warn("Hardal: host must be a full URL such as https://analytics.example.com");
    fail("INVALID_HOST", "Hardal host must be a full URL");
    return;
  }

  const script = document.createElement("script");
  script.async = true;
  script.src = `${host}/tracker.js`;
  script.setAttribute("data-host-url", host);
  script.setAttribute("data-tenant-id", options.tenantId);
  script.setAttribute("data-source-id", options.sourceId);
  script.setAttribute("data-auto-track", String(options.autoTrack !== false));
  script.setAttribute("data-spa", String(options.spa !== false));
  if (options.consent) {
    script.setAttribute("data-consent", options.consent);
  }
  if (options.internalDomains?.length) {
    script.setAttribute("data-internal-domains", options.internalDomains.join(","));
  }
  if (options.nonce) {
    script.nonce = options.nonce;
  }
  script.addEventListener("load", flush);
  script.addEventListener("error", () => fail("TRACKER_LOAD_FAILED", "Hardal tracker script failed to load"));
  document.head.appendChild(script);
}

/** Sends a custom event. */
export function track(eventName: string, data?: EventData): Promise<TrackerResponse> {
  return call("track", [eventName, data]);
}

/** Sends a page_view. Only needed when autoTrack or spa is off. */
export function pageview(url?: string, data?: EventData): Promise<TrackerResponse> {
  return call("pageview", [url, data]);
}

/** Links the visitor to your user ID and, optionally, user properties. */
export function identify(idOrData: string | number | EventData, data?: EventData): Promise<TrackerResponse> {
  return call("identify", [idOrData, data]);
}

/** Records the visitor's consent decision. */
export function consent(state: ConsentState): Promise<TrackerResponse> {
  return call("consent", [state]);
}

/** Current consent state. Returns undefined until the tracker has loaded. */
export function consentStatus(): TrackerResponse | undefined {
  return readyTracker()?.consentStatus();
}
