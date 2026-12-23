# Contributing

## Branches

Work on a branch named after the Linear issue (`feature/dev-1234` or `bug/dev-1234`). Open pull requests into `main`. Do not push to `main`.

Required check: `validate / checks`.

## Develop

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Publish order for 4.0

Do not skip this order. These commands are for the maintainer who publishes; they are not run from CI except the trusted-publish workflow.

1. Before `4.0.0`, keep 3.x installable as `hardal@3` and as the `v3` dist-tag:
   ```bash
   npm dist-tag add hardal@3.6.9 v3
   ```
2. Create a `v3` branch from the last 3.x commit. Publish 3.x fixes from `v3` with `--tag v3`. A `^3` range must never resolve to 4.x.
3. Publish `4.0.0-rc.0` with `--tag next` first. Test that release candidate.
4. Publish `4.0.0` as `latest` only after the release candidate is accepted.

The GitHub publish workflow uses npm trusted publishing (OIDC). It is manual (`workflow_dispatch`) and takes a dist-tag input that defaults to `next`. It does not use an `NPM_TOKEN` secret.

Suggested first publish of this package:

```text
workflow_dispatch dist-tag: next
# after testing
workflow_dispatch dist-tag: latest
```

## Tracker attributes

`init` writes the same `data-*` attributes as Beacon's Setup snippet and Virgo's `tracker.js`. Do not rename them in this package without a matching tracker and snippet change.
