import { asResult, isBrowser, notInBrowser, packageError } from "./result";
import type {
  ConsentValue,
  HardalResult,
  HardalTracker,
  IdentifyInput,
  InitOptions,
  TrackData,
} from "./types";

const TRACKER_PATH = "/tracker.js";
const EXISTING_TAG_WAIT_MS = 10_000;
const POLL_MS = 25;

type QueueItem = {
  run: (tracker: HardalTracker) => Promise<HardalResult> | HardalResult;
  resolve: (result: HardalResult) => void;
};

type LoaderState = {
  initialized: boolean;
  ownedScript: HTMLScriptElement | null;
  pendingConsent: ConsentValue | undefined;
  ready: Promise<HardalResult> | null;
  settled: HardalResult | null;
  queue: QueueItem[];
  polls: Set<() => void>;
};

// The root and React bundles (including mixed ESM/CJS) share one browser loader.
const loaderKey = Symbol.for("hardal.loader.v4");
const browser = typeof window === "undefined"
  ? undefined
  : window as Window & { [loaderKey]?: LoaderState };
const state: LoaderState = browser?.[loaderKey] ?? {
  initialized: false,
  ownedScript: null,
  pendingConsent: undefined,
  ready: null,
  settled: null,
  queue: [],
  polls: new Set(),
};

if (browser) {
  browser[loaderKey] = state;
}

function trackerApi(): HardalTracker | null {
  if (!isBrowser()) {
    return null;
  }
  const hrd = window.hrd;
  if (hrd && typeof hrd.track === "function") {
    return hrd as HardalTracker;
  }
  return null;
}

function normalizeHost(host: string): string {
  let end = host.length;
  while (end > 0 && host[end - 1] === "/") {
    end--;
  }
  return host.slice(0, end);
}

function isTrackerScript(script: HTMLScriptElement): boolean {
  const src = script.getAttribute("src") || script.src || "";
  try {
    const url = new URL(src, window.location.href);
    return url.pathname.endsWith(TRACKER_PATH);
  } catch {
    return src.split("?")[0].endsWith(TRACKER_PATH);
  }
}

function findTrackerScript(): HTMLScriptElement | null {
  const scripts = document.getElementsByTagName("script");
  for (let i = 0; i < scripts.length; i += 1) {
    const script = scripts[i];
    if (script && isTrackerScript(script)) {
      return script;
    }
  }
  return null;
}

function applyConsentAttribute(consent: ConsentValue): void {
  state.pendingConsent = consent;
  if (state.ownedScript) {
    state.ownedScript.setAttribute("data-consent", consent);
  }
}

function stopPolling(): void {
  for (const stop of state.polls) {
    stop();
  }
  state.polls.clear();
}

function settle(result: HardalResult): void {
  if (state.settled) {
    return;
  }
  state.settled = result;
  stopPolling();
  const tracker = result.success ? trackerApi() : null;
  // Keep the live array so calls appended during an await run in order.
  const queued = state.queue;
  void (async () => {
    for (const item of queued) {
      if (!tracker) {
        item.resolve(result);
        continue;
      }
      try {
        item.resolve(asResult(await item.run(tracker)));
      } catch (error: unknown) {
        item.resolve(
          packageError(
            "TRACKER_NOT_STARTED",
            error instanceof Error ? error.message : "Tracker call failed",
          ),
        );
      }
    }
    queued.length = 0;
  })();
}

function waitForTracker(timeoutMs: number | null): Promise<HardalResult> {
  return new Promise((resolve) => {
    const started = Date.now();

    let timer: number | undefined;
    const stop = () => {
      if (timer !== undefined) {
        browser?.clearTimeout(timer);
      }
    };
    state.polls.add(stop);

    const tick = () => {
      if (!state.polls.has(stop) || !isBrowser()) {
        state.polls.delete(stop);
        return;
      }
      if (trackerApi()) {
        resolve({
          success: true,
          data: { ready: true },
          timestamp: new Date().toISOString(),
          path: "hardal",
        });
        return;
      }
      if (timeoutMs !== null && Date.now() - started >= timeoutMs) {
        resolve(
          packageError(
            "TRACKER_TIMEOUT",
            "Tracker tag was already on the page but window.hrd.track did not become a function",
          ),
        );
        return;
      }
      if (state.polls.has(stop)) {
        timer = window.setTimeout(tick, POLL_MS);
      }
    };

    tick();
  });
}

function watchOwnedScript(script: HTMLScriptElement): Promise<HardalResult> {
  return new Promise((resolve) => {
    const finish = () => {
      if (trackerApi()) {
        resolve({
          success: true,
          data: { ready: true },
          timestamp: new Date().toISOString(),
          path: "hardal",
        });
        return;
      }
      resolve(
        packageError(
          "TRACKER_NOT_STARTED",
          "tracker.js loaded but window.hrd.track is not a function (missing tenant or source id)",
        ),
      );
    };

    script.addEventListener("error", () => {
      resolve(
        packageError(
          "SCRIPT_LOAD_FAILED",
          "Failed to load tracker.js from the configured host",
        ),
      );
    });
    script.addEventListener("load", finish);

    if (trackerApi()) {
      finish();
    }
  });
}

function appendTrackerScript(options: InitOptions): HTMLScriptElement {
  const host = normalizeHost(options.host);
  const script = document.createElement("script");
  script.async = true;
  script.src = `${host}${TRACKER_PATH}`;
  script.setAttribute("data-host-url", host);
  script.setAttribute("data-tenant-id", options.tenantId);
  script.setAttribute("data-source-id", options.sourceId);
  script.setAttribute(
    "data-auto-track",
    options.autoTrack === false ? "false" : "true",
  );
  script.setAttribute("data-spa", options.spa === false ? "false" : "true");

  const consent = options.consent ?? state.pendingConsent;
  if (consent === "granted" || consent === "denied") {
    script.setAttribute("data-consent", consent);
    state.pendingConsent = consent;
  }

  if (options.nonce) {
    script.nonce = options.nonce;
    script.setAttribute("nonce", options.nonce);
  }

  state.ownedScript = script;
  const parent = document.head || document.documentElement;
  parent.appendChild(script);
  return script;
}

function validateInit(options: InitOptions): HardalResult | null {
  if (!options || typeof options !== "object") {
    return packageError("INIT_INVALID", "init() requires host, tenantId and sourceId");
  }
  if (!options.host || !options.tenantId || !options.sourceId) {
    return packageError("INIT_INVALID", "init() requires host, tenantId and sourceId");
  }
  return null;
}

export function init(options: InitOptions): Promise<HardalResult> {
  if (!isBrowser()) {
    return Promise.resolve(notInBrowser());
  }

  if (state.initialized) {
    return state.ready ?? Promise.resolve(state.settled ?? notInBrowser());
  }

  const invalid = validateInit(options);
  if (invalid) {
    state.initialized = true;
    state.ready = Promise.resolve(invalid);
    settle(invalid);
    return state.ready;
  }

  state.initialized = true;

  // Only a pre-init timeout can have settled before the first valid init.
  state.settled = null;
  const existing = findTrackerScript();
  if (existing) {
    state.ownedScript = null;
    state.ready = waitForTracker(EXISTING_TAG_WAIT_MS).then((result) => {
      settle(result);
      return result;
    });
    return state.ready;
  }

  const script = appendTrackerScript(options);
  state.ready = watchOwnedScript(script).then((result) => {
    settle(result);
    return result;
  });
  return state.ready;
}

function enqueue(
  run: (tracker: HardalTracker) => Promise<HardalResult> | HardalResult,
): Promise<HardalResult> {
  if (!isBrowser()) {
    return Promise.resolve(notInBrowser());
  }

  if (state.settled && state.queue.length === 0) {
    if (!state.settled.success) {
      return Promise.resolve(state.settled);
    }
    const tracker = trackerApi();
    if (!tracker) {
      return Promise.resolve(
        packageError(
          "TRACKER_NOT_STARTED",
          "window.hrd.track is not a function",
        ),
      );
    }
    return Promise.resolve()
      .then(() => run(tracker))
      .then(asResult);
  }

  return new Promise((resolve) => {
    state.queue.push({ run, resolve });
    if (!state.initialized) {
      void waitForTracker(EXISTING_TAG_WAIT_MS).then((result) => {
        if (!state.initialized && !state.settled) {
          if (result.success && trackerApi()) {
            state.initialized = true;
            settle(result);
            return;
          }
          settle(
            packageError(
              "TRACKER_TIMEOUT",
              "Hardal was not initialized and window.hrd.track did not become a function",
            ),
          );
        }
      });
    }
  });
}

export function track(
  eventName: string,
  data?: TrackData,
): Promise<HardalResult> {
  return enqueue((tracker) => tracker.track(eventName, data));
}

export function pageview(
  targetUrl?: string,
  extraData?: TrackData,
): Promise<HardalResult> {
  return enqueue((tracker) => tracker.pageview(targetUrl, extraData));
}

export function identify(
  idOrData: IdentifyInput,
  data?: TrackData,
): Promise<HardalResult> {
  return enqueue((tracker) => tracker.identify(idOrData, data));
}

export function consent(value: ConsentValue): Promise<HardalResult> {
  if (!isBrowser()) {
    return Promise.resolve(notInBrowser());
  }

  if (value === "granted" || value === "denied") {
    if (!trackerApi()) {
      applyConsentAttribute(value);
    }
  }

  return enqueue((tracker) => tracker.consent(value));
}

export function consentStatus(): Promise<HardalResult> {
  if (!isBrowser()) {
    return Promise.resolve(notInBrowser());
  }

  const tracker = trackerApi();
  if (!state.queue.length && tracker && typeof tracker.consentStatus === "function") {
    return Promise.resolve(asResult(tracker.consentStatus()));
  }

  return enqueue((ready) => {
    if (typeof ready.consentStatus === "function") {
      return ready.consentStatus();
    }
    return packageError(
      "TRACKER_NOT_STARTED",
      "window.hrd.consentStatus is not a function",
    );
  });
}

export function resetLoaderForTests(): void {
  stopPolling();
  state.initialized = false;
  state.ownedScript = null;
  state.pendingConsent = undefined;
  state.ready = null;
  state.settled = null;
  state.queue = [];
}
