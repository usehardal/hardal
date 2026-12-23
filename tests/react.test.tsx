import React, { StrictMode } from "react";
import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HardalProvider, useHardal } from "../src/react";
import {
  HOST,
  SOURCE_ID,
  TENANT_ID,
  interceptTrackerScripts,
  resetDom,
  restoreAppendChild,
  trackerTags,
} from "./helpers";

function Probe() {
  const hardal = useHardal();
  return hardal.track.name;
}

describe("HardalProvider", () => {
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
  });

  it("adds only one tracker tag under React Strict Mode", async () => {
    interceptTrackerScripts();
    render(
      <StrictMode>
        <HardalProvider host={HOST} tenantId={TENANT_ID} sourceId={SOURCE_ID}>
          <Probe />
        </HardalProvider>
      </StrictMode>,
    );

    await viWait();
    expect(trackerTags()).toHaveLength(1);
  });
});

describe("HardalProvider SSR", () => {
  it("renders on the server without crashing", () => {
    const html = renderToString(
      <HardalProvider host={HOST} tenantId={TENANT_ID} sourceId={SOURCE_ID}>
        <span>ok</span>
      </HardalProvider>,
    );
    expect(html).toContain("ok");
  });
});

async function viWait() {
  await new Promise((resolve) => setTimeout(resolve, 30));
}
