import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

type Hardal = typeof import("../src/index");
type Recorded = { calls: unknown[][]; attributes: Record<string, string | null> };

// Stands in for tracker.js: reads its own tag like the real one, defines
// window.hrd and records every call.
const stubTracker = `(function () {
  var script = document.currentScript;
  var names = ["data-host-url", "data-tenant-id", "data-source-id", "data-auto-track", "data-spa", "data-consent", "data-internal-domains"];
  var recorded = { calls: [], attributes: {} };
  names.forEach(function (name) { recorded.attributes[name] = script.getAttribute(name); });
  window.__recorded = recorded;
  function method(name) {
    return function () {
      recorded.calls.push([name].concat(Array.prototype.slice.call(arguments)));
      return Promise.resolve({ success: true, data: { name: name }, timestamp: "t" });
    };
  }
  window.hrd = {
    track: method("track"),
    pageview: method("pageview"),
    identify: method("identify"),
    consent: method("consent"),
    consentStatus: function () { return { success: true, data: { consent: "granted" }, timestamp: "t" }; },
  };
})();`;

const trackerOrigin = "https://analytics.example.com";
const missingOrigin = "https://missing.example.com";
// Serves a tracker.js that loads but never defines window.hrd, like the real
// one does when tenantId or sourceId is missing.
const silentOrigin = "https://silent.example.com";

const options = {
  host: `${trackerOrigin}/`,
  tenantId: "11111111-1111-4111-8111-111111111111",
  sourceId: "22222222-2222-4222-8222-222222222222",
};

let loads = 0;

beforeAll(() =>
  GlobalRegistrator.register({
    url: "https://shop.example.com/",
    settings: {
      enableJavaScriptEvaluation: true,
      // Serves the stub in place of the network: only trackerOrigin has tracker.js.
      fetch: {
        interceptor: {
          beforeAsyncRequest: async ({ request, window }) =>
            request.url === `${trackerOrigin}/tracker.js` || request.url === `${silentOrigin}/tracker.js`
              ? new window.Response(request.url === `${trackerOrigin}/tracker.js` ? stubTracker : "", {
                  headers: { "content-type": "text/javascript" },
                })
              : new window.Response("not found", { status: 404 }),
        },
      },
    },
  }),
);
afterAll(() => GlobalRegistrator.unregister());
afterEach(() => {
  document.head.innerHTML = "";
  delete (window as { hrd?: unknown }).hrd;
  delete (window as { __recorded?: unknown }).__recorded;
});

// Each test gets a fresh copy of the module so its queue and init state start empty.
function freshModule(): Promise<Hardal> {
  loads += 1;
  return import(`../src/index.ts?load=${loads}`);
}

function recorded(): Recorded {
  return (window as unknown as { __recorded: Recorded }).__recorded;
}

function trackerScripts() {
  return document.querySelectorAll<HTMLScriptElement>('script[src$="/tracker.js"]');
}

describe("init", () => {
  test("adds one tracker script that reads the options as its attributes", async () => {
    const hardal = await freshModule();
    hardal.init({ ...options, spa: false, consent: "denied", internalDomains: ["example.com", "shop.example.net"], nonce: "abc" });
    hardal.init(options);
    await hardal.track("ready");

    expect(trackerScripts().length).toBe(1);
    const script = trackerScripts()[0];
    expect(script.src).toBe(`${trackerOrigin}/tracker.js`);
    expect(script.async).toBe(true);
    expect(script.nonce).toBe("abc");
    expect(recorded().attributes).toEqual({
      "data-host-url": trackerOrigin,
      "data-tenant-id": options.tenantId,
      "data-source-id": options.sourceId,
      "data-auto-track": "true",
      "data-spa": "false",
      "data-consent": "denied",
      "data-internal-domains": "example.com,shop.example.net",
    });
  });

  test("leaves out optional attributes that were not set", async () => {
    const hardal = await freshModule();
    hardal.init(options);
    await hardal.track("ready");

    expect(recorded().attributes["data-spa"]).toBe("true");
    expect(recorded().attributes["data-consent"]).toBeNull();
    expect(recorded().attributes["data-internal-domains"]).toBeNull();
  });

  test("uses the tracker tag already on the page instead of adding a second one", async () => {
    const existing = document.createElement("script");
    existing.async = true;
    existing.setAttribute("data-tenant-id", options.tenantId);
    existing.setAttribute("data-source-id", options.sourceId);
    existing.src = `${trackerOrigin}/tracker.js`;
    document.head.appendChild(existing);

    const hardal = await freshModule();
    hardal.init(options);
    const response = await hardal.track("signup");

    expect(trackerScripts().length).toBe(1);
    expect(response.success).toBe(true);
    expect(recorded().calls).toEqual([["track", "signup", undefined]]);
  });

  test("rejects a host that is not a full URL", async () => {
    const hardal = await freshModule();
    const warn = console.warn;
    console.warn = () => {};
    hardal.init({ ...options, host: "analytics.example.com" });
    console.warn = warn;

    expect(trackerScripts().length).toBe(0);
    expect((await hardal.track("signup")).error?.code).toBe("INVALID_HOST");
  });
});

describe("calls before the tracker loads", () => {
  test("are sent once, in order, when it loads", async () => {
    const hardal = await freshModule();
    const pending = [hardal.track("before_init", { step: 1 })];
    hardal.init(options);
    pending.push(
      hardal.identify("user-1", { plan: "pro" }),
      hardal.consent("granted"),
      hardal.pageview("/pricing"),
    );
    expect(hardal.consentStatus()).toBeUndefined();

    const responses = await Promise.all(pending);

    expect(recorded().calls).toEqual([
      ["track", "before_init", { step: 1 }],
      ["identify", "user-1", { plan: "pro" }],
      ["consent", "granted"],
      ["pageview", "/pricing", undefined],
    ]);
    expect(responses.map((r) => r.data?.name)).toEqual(["track", "identify", "consent", "pageview"]);

    await hardal.track("after_load");
    expect(recorded().calls.length).toBe(5);
    expect(recorded().calls[4]).toEqual(["track", "after_load", undefined]);
    expect(hardal.consentStatus()?.data?.consent).toBe("granted");
  });

  test("resolve with an error when the script fails to load", async () => {
    const hardal = await freshModule();
    const error = console.error;
    console.error = () => {};
    hardal.init({ ...options, host: missingOrigin });
    const response = await hardal.track("signup");
    console.error = error;

    expect(response.error?.code).toBe("TRACKER_LOAD_FAILED");
    expect((await hardal.track("later")).error?.code).toBe("TRACKER_LOAD_FAILED");
  });
});

describe("a tracker that does not start", () => {
  test("resolves queued and later calls with an error", async () => {
    const hardal = await freshModule();
    hardal.init({ ...options, host: silentOrigin });

    expect((await hardal.track("signup")).error?.code).toBe("TRACKER_NOT_LOADED");
    expect((await hardal.track("later")).error?.code).toBe("TRACKER_NOT_LOADED");
  });

  test("gives up on a tracker tag already on the page that failed before init", async () => {
    const existing = document.createElement("script");
    existing.async = true;
    existing.setAttribute("data-source-id", options.sourceId);
    const failed = new Promise((resolve) => existing.addEventListener("error", resolve));
    const error = console.error;
    console.error = () => {};
    existing.src = `${missingOrigin}/tracker.js`;
    document.head.appendChild(existing);
    await failed;
    console.error = error;

    const hardal = await freshModule();
    const timers: (() => void)[] = [];
    const setTimeout = window.setTimeout;
    window.setTimeout = ((callback: () => void) => timers.push(callback)) as typeof window.setTimeout;
    hardal.init(options);
    window.setTimeout = setTimeout;
    const pending = hardal.track("signup");
    timers.forEach((run) => run());

    expect((await pending).error?.code).toBe("TRACKER_LOAD_FAILED");
  });
});

describe("without a browser", () => {
  test("does nothing and does not throw", () => {
    const entry = `${import.meta.dir}/../src/index.ts`;
    const run = Bun.spawnSync({
      cmd: [
        process.execPath,
        "-e",
        `const h = await import(${JSON.stringify(entry)});
         h.init(${JSON.stringify(options)});
         const r = await h.track("signup");
         console.log(JSON.stringify([r.error.code, h.consentStatus() === undefined]));`,
      ],
    });
    expect(run.stderr.toString()).toBe("");
    expect(JSON.parse(run.stdout.toString())).toEqual(["NOT_IN_BROWSER", true]);
  });
});
