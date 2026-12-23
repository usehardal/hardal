import { resetLoaderForTests } from "../src/loader";

export const TENANT_ID = "11111111-1111-4111-8111-111111111111";
export const SOURCE_ID = "22222222-2222-4222-8222-222222222222";
export const HOST = "https://collect.example.com";

export type StubCall = [string, ...unknown[]];

export type StubState = {
  consent: string | null;
  autoTrack: string | null;
  calls: StubCall[];
};

declare global {
  interface Window {
    __hardalStub?: StubState;
  }
}

function envelope(data: Record<string, unknown> = {}) {
  return {
    success: true as const,
    data,
    timestamp: new Date().toISOString(),
    path: "/collect/",
  };
}

export function installTrackerStub(script: HTMLScriptElement): void {
  const consent = script.getAttribute("data-consent");
  const autoTrack = script.getAttribute("data-auto-track");
  const state: StubState = {
    consent,
    autoTrack,
    calls: [],
  };
  window.__hardalStub = state;

  if (autoTrack !== "false") {
    state.calls.push(["page_view", consent]);
  }

  window.hrd = {
    track: (eventName, data) => {
      state.calls.push(["track", eventName, data]);
      return Promise.resolve(envelope({ accepted: true, queued: true }));
    },
    pageview: (targetUrl, extraData) => {
      state.calls.push(["pageview", targetUrl, extraData]);
      return Promise.resolve(envelope({ accepted: true }));
    },
    identify: (idOrData, data) => {
      state.calls.push(["identify", idOrData, data]);
      return Promise.resolve(envelope({ identified: true }));
    },
    consent: (value) => {
      state.consent = value;
      state.calls.push(["consent", value]);
      return Promise.resolve(envelope({ consent: value }));
    },
    consentStatus: () => ({
      success: true as const,
      data: {
        consent: (state.consent === "granted" || state.consent === "denied"
          ? state.consent
          : "unknown") as "granted" | "denied" | "unknown",
      },
      timestamp: new Date().toISOString(),
      path: "/collect/",
    }),
  };
}

export function interceptTrackerScripts(options?: {
  fail?: boolean;
  neverStart?: boolean;
  delayMs?: number;
}): { scripts: HTMLScriptElement[] } {
  const scripts: HTMLScriptElement[] = [];

  Node.prototype.appendChild = function <T extends Node>(child: T): T {
    const isTracker =
      child instanceof HTMLScriptElement &&
      (child.getAttribute("src") || "").includes("/tracker.js");
    if (isTracker && child instanceof HTMLScriptElement) {
      child.type = "application/json";
    }
    const result = originalAppendChild.call(this, child) as T;
    if (isTracker && child instanceof HTMLScriptElement) {
      scripts.push(child);
      const run = () => {
        if (options?.fail) {
          child.dispatchEvent(new Event("error"));
          return;
        }
        if (!options?.neverStart) {
          installTrackerStub(child);
        }
        child.dispatchEvent(new Event("load"));
      };
      if (options?.delayMs) {
        window.setTimeout(run, options.delayMs);
      } else {
        queueMicrotask(run);
      }
    }
    return result;
  };

  return { scripts };
}

const originalAppendChild = Node.prototype.appendChild;

export function restoreAppendChild(): void {
  Node.prototype.appendChild = originalAppendChild;
}

function suppressTrackerNetwork(): void {
  Node.prototype.appendChild = function <T extends Node>(child: T): T {
    const isTracker =
      child instanceof HTMLScriptElement &&
      (child.getAttribute("src") || "").includes("/tracker.js");
    if (isTracker && child instanceof HTMLScriptElement) {
      child.type = "application/json";
    }
    return originalAppendChild.call(this, child) as T;
  };
}

export function resetDom(): void {
  resetLoaderForTests();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete window.hrd;
  delete window.virgo;
  delete window.__hardalStub;
  suppressTrackerNetwork();
}

export function trackerTags(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll("script")).filter((script) =>
    (script.getAttribute("src") || "").includes("/tracker.js"),
  );
}
