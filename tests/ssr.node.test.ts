import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  consent,
  consentStatus,
  identify,
  init,
  pageview,
  track,
} from "../src/loader";
import { HardalProvider } from "../src/react";

describe("SSR without a DOM", () => {
  it("resolves every call with NOT_IN_BROWSER and queues nothing", async () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");

    const results = await Promise.all([
      init({
        host: "https://collect.example.com",
        tenantId: "11111111-1111-4111-8111-111111111111",
        sourceId: "22222222-2222-4222-8222-222222222222",
      }),
      track("ssr_event"),
      pageview(),
      identify("user-1"),
      consent("granted"),
      consentStatus(),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({
        success: false,
        error: { code: "NOT_IN_BROWSER" },
      });
    }
  });

  it("server-renders HardalProvider without crashing", () => {
    const html = renderToString(
      createElement(
        HardalProvider,
        {
          host: "https://collect.example.com",
          tenantId: "11111111-1111-4111-8111-111111111111",
          sourceId: "22222222-2222-4222-8222-222222222222",
        },
        createElement("span", null, "ok"),
      ),
    );
    expect(html).toContain("ok");
  });
});
