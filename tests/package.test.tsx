import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import {
  HOST, SOURCE_ID, TENANT_ID, interceptTrackerScripts, resetDom, restoreAppendChild,
} from "./helpers";

beforeAll(() => {
  execFileSync("node_modules/.bin/tsup");
  execFileSync(process.execPath, ["scripts/preserve-use-client.mjs"]);
}, 60_000);

beforeEach(resetDom);
afterEach(() => {
  cleanup();
  restoreAppendChild();
  resetDom();
});

async function entry(name: string) {
  const path = `../dist/${name}`;
  return name.endsWith(".cjs") ? createRequire(import.meta.url)(path) : import(path);
}

it.each([
  ["index.js", "react.js"],
  ["index.cjs", "react.cjs"],
  ["index.js", "react.cjs"],
  ["index.cjs", "react.js"],
])("shares pending consent between %s and %s", async (root, react) => {
  const { consent } = await entry(root);
  const { HardalProvider } = await entry(react);
  const { scripts } = interceptTrackerScripts();
  const pending = consent("denied");
  render(<HardalProvider host={HOST} tenantId={TENANT_ID} sourceId={SOURCE_ID} />);
  expect(scripts[0].getAttribute("data-consent")).toBe("denied");
  await pending;
});
