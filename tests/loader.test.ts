import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  consent,
  consentStatus,
  identify,
  init,
  pageview,
  track,
} from "../src/loader";
import {
  HOST,
  SOURCE_ID,
  TENANT_ID,
  interceptTrackerScripts,
  installTrackerStub,
  resetDom,
  restoreAppendChild,
  trackerTags,
} from "./helpers";

const PINNED_ATTRIBUTES = [
  "data-host-url",
  "data-tenant-id",
  "data-source-id",
  "data-auto-track",
  "data-spa",
  "data-consent",
] as const;

describe("hardal loader", () => {
  let restoreAppend: (() => void) | undefined;

  beforeEach(() => {
    resetDom();
    restoreAppend = () => {
      resetDom();
    };
  });

  afterEach(() => {
    restoreAppend?.();
    restoreAppendChild();
    resetDom();
    vi.useRealTimers();
  });

  it("clears all pending polls on reset and settlement", async () => {
    vi.useFakeTimers();
    void track("first");
    void track("second");
    expect(vi.getTimerCount()).toBe(2);
    resetDom();
    expect(vi.getTimerCount()).toBe(0);

    const pending = track("third");
    await init({ host: "", tenantId: TENANT_ID, sourceId: SOURCE_ID });
    await pending;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps new calls behind a pending queue after init resolves", async () => {
    const first = track("first");
    const second = track("second");
    const ready = init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    const [script] = trackerTags();
    installTrackerStub(script);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const original = window.hrd!.track!;
    const calls = vi.fn(original).mockImplementationOnce(async (name) => {
      await gate;
      return original(name);
    });
    window.hrd!.track = calls;
    script.dispatchEvent(new Event("load"));
    await ready;
    const third = track("third");
    await Promise.resolve();
    release();
    await Promise.all([first, second, third]);
    expect(calls.mock.calls.map(([name]) => name)).toEqual(["first", "second", "third"]);
  });

  it("recovers when valid init follows a pre-init timeout", async () => {
    vi.useFakeTimers();
    const early = track("early");
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await early).toMatchObject({ error: { code: "TRACKER_TIMEOUT" } });

    interceptTrackerScripts();
    const ready = await init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    expect(ready.success).toBe(true);
    expect((await track("later")).success).toBe(true);
    expect(window.__hardalStub?.calls).toContainEqual(["track", "later", undefined]);
  });

  it.each([
    [HOST, HOST],
    [`${HOST}/`, HOST],
    [`${HOST}/a//b////`, `${HOST}/a//b`],
    ["///", ""],
  ])("removes only trailing slashes from host %s", async (host, expected) => {
    interceptTrackerScripts();
    await init({ host, tenantId: TENANT_ID, sourceId: SOURCE_ID });

    const [script] = trackerTags();
    expect(script.getAttribute("src")).toBe(`${expected}/tracker.js`);
    expect(script.getAttribute("data-host-url")).toBe(expected);
  });

  it("maps init options onto the Beacon tracker attribute list", async () => {
    interceptTrackerScripts();
    await init({
      host: `${HOST}/`,
      tenantId: TENANT_ID,
      sourceId: SOURCE_ID,
      autoTrack: true,
      spa: false,
      consent: "denied",
      nonce: "nonce-1",
    });

    const [script] = trackerTags();
    expect(script).toBeTruthy();
    expect(script.async).toBe(true);
    expect(script.getAttribute("src")).toBe(`${HOST}/tracker.js`);
    expect(script.getAttribute("data-host-url")).toBe(HOST);
    expect(script.getAttribute("data-tenant-id")).toBe(TENANT_ID);
    expect(script.getAttribute("data-source-id")).toBe(SOURCE_ID);
    expect(script.getAttribute("data-auto-track")).toBe("true");
    expect(script.getAttribute("data-spa")).toBe("false");
    expect(script.getAttribute("data-consent")).toBe("denied");
    expect(script.getAttribute("nonce")).toBe("nonce-1");

    for (const name of PINNED_ATTRIBUTES) {
      expect(script.hasAttribute(name)).toBe(true);
    }
  });

  it("defaults autoTrack and spa to true and omits data-consent when unset", async () => {
    interceptTrackerScripts();
    await init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    const [script] = trackerTags();
    expect(script.getAttribute("data-auto-track")).toBe("true");
    expect(script.getAttribute("data-spa")).toBe("true");
    expect(script.hasAttribute("data-consent")).toBe(false);
  });

  it("adds only one tag when init is called repeatedly", async () => {
    interceptTrackerScripts();
    const options = { host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID };
    await Promise.all([init(options), init(options), init(options)]);
    expect(trackerTags()).toHaveLength(1);
  });

  it("reuses an existing tracker tag", async () => {
    const existing = document.createElement("script");
    existing.src = `${HOST}/tracker.js`;
    existing.setAttribute("data-tenant-id", TENANT_ID);
    existing.setAttribute("data-source-id", SOURCE_ID);
    document.head.appendChild(existing);
    installTrackerStub(existing);

    interceptTrackerScripts();
    await init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    expect(trackerTags()).toHaveLength(1);
    expect(trackerTags()[0]).toBe(existing);
  });

  it("queues calls made before the tracker is ready and sends them once, in order", async () => {
    interceptTrackerScripts({ delayMs: 20 });
    const pending = [
      track("first", { n: 1 }),
      pageview("/pricing"),
      identify("user-1", { plan: "pro" }),
      track("second"),
    ];
    await init({
      host: HOST,
      tenantId: TENANT_ID,
      sourceId: SOURCE_ID,
      autoTrack: false,
    });
    const results = await Promise.all(pending);
    expect(results.every((result) => result.success)).toBe(true);
    expect(window.__hardalStub?.calls).toEqual([
      ["track", "first", { n: 1 }],
      ["pageview", "/pricing", undefined],
      ["identify", "user-1", { plan: "pro" }],
      ["track", "second", undefined],
    ]);
  });

  it("resolves SCRIPT_LOAD_FAILED when tracker.js fails to load", async () => {
    interceptTrackerScripts({ fail: true });
    const ready = init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    const queued = track("after_fail");
    await expect(ready).resolves.toMatchObject({
      success: false,
      error: { code: "SCRIPT_LOAD_FAILED" },
    });
    await expect(queued).resolves.toMatchObject({
      success: false,
      error: { code: "SCRIPT_LOAD_FAILED" },
    });
  });

  it("resolves TRACKER_NOT_STARTED when tracker.js loads but never starts", async () => {
    interceptTrackerScripts({ neverStart: true });
    const ready = init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    const queued = track("never");
    await expect(ready).resolves.toMatchObject({
      success: false,
      error: { code: "TRACKER_NOT_STARTED" },
    });
    await expect(queued).resolves.toMatchObject({
      success: false,
      error: { code: "TRACKER_NOT_STARTED" },
    });
  });

  it("sets data-consent on the package tag when consent() runs before tracker.js", async () => {
    interceptTrackerScripts({ delayMs: 30 });
    const initPromise = init({
      host: HOST,
      tenantId: TENANT_ID,
      sourceId: SOURCE_ID,
    });
    const consentPromise = consent("denied");
    const [script] = trackerTags();
    expect(script.getAttribute("data-consent")).toBe("denied");
    await initPromise;
    await consentPromise;
    expect(window.__hardalStub?.calls[0]).toEqual(["page_view", "denied"]);
    expect(window.__hardalStub?.consent).toBe("denied");
  });

  it("applies consent() called before init() to the tag that init appends", async () => {
    interceptTrackerScripts({ delayMs: 20 });
    const consentPromise = consent("granted");
    const initPromise = init({
      host: HOST,
      tenantId: TENANT_ID,
      sourceId: SOURCE_ID,
    });
    await initPromise;
    const [script] = trackerTags();
    expect(script.getAttribute("data-consent")).toBe("granted");
    await consentPromise;
    expect(window.__hardalStub?.calls[0]).toEqual(["page_view", "granted"]);
  });

  it("returns the tracker consentStatus envelope after load", async () => {
    interceptTrackerScripts();
    await init({
      host: HOST,
      tenantId: TENANT_ID,
      sourceId: SOURCE_ID,
      consent: "granted",
      autoTrack: false,
    });
    await expect(consentStatus()).resolves.toMatchObject({
      success: true,
      data: { consent: "granted" },
      path: "/collect/",
    });
  });

  it("waits for load before resolving consentStatus()", async () => {
    interceptTrackerScripts({ delayMs: 20 });
    const pending = consentStatus();
    await init({
      host: HOST,
      tenantId: TENANT_ID,
      sourceId: SOURCE_ID,
      autoTrack: false,
    });
    await expect(pending).resolves.toMatchObject({
      success: true,
      data: { consent: "unknown" },
    });
  });

  it("times out when a pre-existing tag never starts", async () => {
    vi.useFakeTimers();
    const existing = document.createElement("script");
    existing.src = `${HOST}/tracker.js`;
    document.head.appendChild(existing);

    const ready = init({ host: HOST, tenantId: TENANT_ID, sourceId: SOURCE_ID });
    const queued = track("late");
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(ready).resolves.toMatchObject({
      success: false,
      error: { code: "TRACKER_TIMEOUT" },
    });
    await expect(queued).resolves.toMatchObject({
      success: false,
      error: { code: "TRACKER_TIMEOUT" },
    });
  });
});
