import { afterEach, expect, test, vi } from "vitest";
import { isBackendHealthy } from "./health";

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  [200, { status: "ok" }, true],
  [503, { status: "ok" }, false],
  [200, { status: "unavailable" }, false],
  [200, null, false],
])(
  "health response %i with body %j yields %s",
  async (status, body, healthy) => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json(body, { status })),
    );
    expect(await isBackendHealthy(new AbortController().signal)).toBe(healthy);
  },
);
