import type { MachineHistory } from "@bottlemap/contracts";
import { describe, expect, it } from "vitest";
import { historyBars, historyLabels, reportCountLabel } from "./history";
import { mapStyleUrl, storeTilesUrl } from "./mapStyle";
import { directionsUrls } from "./navigation";

describe("navigation hand-off", () => {
  it("builds walking directions per platform", () => {
    const to = { lat: 51.7592, lng: 19.456 };
    expect(directionsUrls("ios", to)[0]).toBe("maps://?daddr=51.7592,19.456&dirflg=w");
    const android = directionsUrls("android", to, "Piotrkowska 112");
    expect(android[0]).toBe("google.navigation:q=51.7592,19.456&mode=w");
    expect(android[1]).toContain("(Piotrkowska%20112)");
    expect(android[2]).toContain("travelmode=walking");
  });
});

describe("map style", () => {
  it("resolves light/dark style URLs", () => {
    expect(mapStyleUrl("dark", "https://cdn/x/{theme}.json")).toBe("https://cdn/x/dark.json");
    expect(mapStyleUrl("dark", "https://cdn/l.json", "https://cdn/d.json")).toBe("https://cdn/d.json");
    expect(mapStyleUrl("light", "https://cdn/l.json", "https://cdn/d.json")).toBe("https://cdn/l.json");
    expect(storeTilesUrl("https://api.x/")).toBe("https://api.x/tiles/stores/{z}/{x}/{y}.mvt");
  });
});

describe("24h history", () => {
  const history: MachineHistory = {
    machineId: "m1",
    window: "24h",
    totalReports: 12,
    buckets: Array.from({ length: 24 }, (_, i) => ({
      hourStart: new Date(Date.UTC(2026, 9, 27, 23 + i)).toISOString(),
      dominantStatus: i === 10 ? ("FULL" as const) : ("WORKING" as const),
      reportCount: i === 10 ? 4 : 1,
    })),
  };

  it("normalises bars to the busiest hour", () => {
    const bars = historyBars(history);
    expect(bars).toHaveLength(24);
    expect(bars[10]).toEqual({ value: 1, status: "FULL" });
    expect(bars[0]!.value).toBe(0.25);
    expect(historyBars(undefined)).toEqual([]);
  });

  it("labels every 6 hours and ends with 'teraz'", () => {
    expect(historyLabels(history)).toEqual(["00:00", "06:00", "12:00", "18:00", "teraz"]);
  });

  it("pluralises report counts", () => {
    expect(reportCountLabel(12)).toBe("12 zgłoszeń");
    expect(reportCountLabel(3)).toBe("3 zgłoszenia");
    expect(reportCountLabel(1)).toBe("1 zgłoszenie");
  });
});
