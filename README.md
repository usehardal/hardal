<p align="center">
  <a href="https://usehardal.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://imge.usehardal.com/cdn/logo/new/svg/hnav0hronsb1fttdnmph.svg?raw=1">
      <source media="(prefers-color-scheme: light)" srcset="https://imge.usehardal.com/cdn/logo/new/svg/ptlior6hfvknmblekenh.svg?raw=1">
      <img src="https://imge.usehardal.com/cdn/logo/new/svg/ptlior6hfvknmblekenh.svg?raw=1" alt="Hardal" width="180">
    </picture>
  </a>
</p>

# Hardal JavaScript SDK

`hardal` 4.x installs the current Hardal tracker (`tracker.js`) and forwards calls to `window.hrd`. It does not collect events itself.

[![Package license: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://www.npmjs.com/package/hardal) [![npm version](https://img.shields.io/npm/v/hardal.svg)](https://www.npmjs.com/package/hardal)

## Legacy 3.x

Hardal 3.x is a different SDK (website id, Signal `/push/hardal`, `Hardal` class). Stay on the 3.x line if you still use that API:

```bash
npm install hardal@3
```

A `^3` range never resolves to 4.x. See [CONTRIBUTING.md](CONTRIBUTING.md) for the 3.x / 4.0 publish order.

## Install

```bash
npm install hardal@next
```

`4.0.0-rc.0` is published on the `next` dist-tag first. After the release candidate is tested, `4.0.0` becomes `latest`.

## Browser

```ts
import { init, track, pageview, identify, consent, consentStatus } from "hardal";

await init({
  host: "https://analytics.example.com",
  tenantId: "11111111-1111-4111-8111-111111111111",
  sourceId: "22222222-2222-4222-8222-222222222222",
  autoTrack: true,
  spa: true,
  consent: "denied",
});

await track("signup_button_click", { plan: "pro" });
await identify("user-123", { plan: "pro" });
await consent("granted");
await consentStatus();
```

`init` appends one async script:

```html
<script
  async
  src="{host}/tracker.js"
  data-host-url="{host}"
  data-tenant-id="{tenantId}"
  data-source-id="{sourceId}"
  data-auto-track="true"
  data-spa="true"
  data-consent="denied"
></script>
```

These are the same attributes as the Beacon Setup browser snippet. `autoTrack` and `spa` default to `true`. `data-consent` is set only when `consent` is passed to `init`, or when `consent()` runs before `tracker.js` starts. Optional `nonce` is copied onto the tag.

If a `tracker.js` tag is already on the page, `init` reuses it and does not add another. A second `init()` is a no-op: `tracker.js` has no double-load guard.

Calls made before `window.hrd.track` is a function are queued and sent once, in order, when the tracker is ready. Every call resolves. Failures use:

| Code | When |
| --- | --- |
| `NOT_IN_BROWSER` | No `window` / `document` (SSR). Nothing is queued. |
| `SCRIPT_LOAD_FAILED` | The package's `tracker.js` tag fired `error`. |
| `TRACKER_NOT_STARTED` | The script loaded but `window.hrd.track` is not a function (missing tenant or source id). |
| `TRACKER_TIMEOUT` | A tag that was already on the page never started within 10 seconds. |
| `INIT_INVALID` | `init` was called without `host`, `tenantId`, or `sourceId`. |

The tracker itself may also return `INVALID_EVENT_NAME`, `CONSENT_REQUIRED`, `NETWORK_ERROR`, `TRACKER_ERROR`, and `HTTP_ERROR`.

### Consent before load

If `consent("granted" | "denied")` runs before the package's own tag executes, the package sets `data-consent` on that tag (or holds the value until `init` appends it). The tracker's first automatic `page_view` then carries that consent. The `consent()` call is still queued and sent to `window.hrd.consent` after start.

If the tag was already on the page and was not inserted by this package, the package does not rewrite its attributes. Early `consent()` is queued and applied through `window.hrd.consent` after the tracker starts. The first automatic `page_view` uses whatever `data-consent` that existing tag already had.

### `consentStatus()`

`window.hrd.consentStatus()` is synchronous and returns `{ success, data: { consent }, timestamp, path }` where `consent` is `"granted"`, `"denied"`, or `"unknown"`.

The package `consentStatus()` always returns a Promise of that envelope:

- After load: resolves immediately with the tracker's current envelope.
- Before load: waits until the tracker is ready (or until a load / start / timeout error), then returns the tracker envelope or the package error. Consent set before load is visible after the tracker starts.

## React and Next.js

`react` `>=16.8` is an optional peer dependency. `hardal/react` is a client module (`"use client"`).

```tsx
"use client";

import { HardalProvider, useHardal } from "hardal/react";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <HardalProvider
      host="https://analytics.example.com"
      tenantId="11111111-1111-4111-8111-111111111111"
      sourceId="22222222-2222-4222-8222-222222222222"
    >
      {children}
    </HardalProvider>
  );
}

export function SignupButton() {
  const { track } = useHardal();
  return (
    <button type="button" onClick={() => void track("signup_button_click")}>
      Sign up
    </button>
  );
}
```

Mount `HardalProvider` once in the App Router root layout (via a client providers file). React Strict Mode still inserts a single tag. Server rendering of the provider does not touch the DOM; `track()` on the server resolves `NOT_IN_BROWSER`.

## Result envelope

Successful and failed tracker calls use:

```ts
type HardalResult =
  | { success: true; data: Record<string, unknown>; timestamp: string; path: string }
  | { success: false; error: { code: string; message: string; details?: unknown }; timestamp: string; path: string };
```

`consent` arguments are `"granted" | "denied"`.

## Examples

- [examples/vite-react](examples/vite-react)
- [examples/nextjs-app-router](examples/nextjs-app-router)

## License

MIT. See [the package on npm](https://www.npmjs.com/package/hardal).
