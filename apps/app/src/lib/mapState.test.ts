import { describe, expect, it } from "vitest";
import { featureStateUpdates, storeFeatureStatus } from "./mapState";
import { indexFeed } from "./statusFeed";
import { webDirectionsUrl } from "./navigation";
import { reportProblemMessage } from "./problems";

const feed = indexFeed({
  generatedAt: "2026-10-28T12:00:00Z",
  entries: [
    ["m1", "FULL", 80, 0, null],
    ["m2", "WORKING", 90, 0, null],
  ],
});

describe("map feature-state join", () => {
  it("uses the first machine and UNKNOWN when absent", () => {
    expect(storeFeatureStatus({ storeId: "s1", machineId: "m1" }, feed)).toBe("FULL");
    expect(storeFeatureStatus({ storeId: "s2", machineIds: "m2,m3" }, feed)).toBe("WORKING");
    expect(storeFeatureStatus({ storeId: "s3", machineId: "zz" }, feed)).toBe("UNKNOWN");
  });

  it("emits only changed stores, once per storeId", () => {
    const applied = new Map();
    const features = [
      { properties: { storeId: "s1", machineId: "m1" } },
      { properties: { storeId: "s1", machineId: "m1" } },
      { properties: { storeId: "s2", machineId: "m2" } },
      { properties: null },
    ];
    expect(featureStateUpdates(features, feed, applied)).toEqual([
      { id: "s1", status: "FULL" },
      { id: "s2", status: "WORKING" },
    ]);
    expect(featureStateUpdates(features, feed, applied)).toEqual([]);
  });
});

describe("web navigation hand-off", () => {
  it("uses maps:// on iOS and Google Maps walking directions elsewhere", () => {
    const to = { lat: 51.75, lng: 19.45 };
    expect(webDirectionsUrl(to, true)).toBe("maps://?daddr=51.75,19.45&dirflg=w");
    expect(webDirectionsUrl(to, false)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=51.75,19.45&travelmode=walking",
    );
  });
});

describe("new problem codes", () => {
  it("maps the bot check and CSRF rejections", () => {
    expect(reportProblemMessage({ code: "BOT_CHECK_FAILED" })).toMatch(/Weryfikacja/);
    expect(reportProblemMessage({ code: "CSRF_TOKEN_INVALID" })).toMatch(/Sesja wygasła/);
  });
});
