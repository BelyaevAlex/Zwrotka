import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { signSession } from "../src/http/auth";
import { createGeocodingModule, fakeGeocoder } from "../src/modules/geocoding";
import { addressLabel } from "../src/modules/geocoding/types";
import { stubRuntime } from "./helpers";

async function app() {
  const runtime = await stubRuntime([createGeocodingModule({ geocoder: fakeGeocoder() })]);
  const instance = await buildApp(runtime, "read");
  const headers = {
    authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "u1")}`,
  };
  return { instance, headers, close: () => instance.close().then(() => runtime.close()) };
}

describe("GET /v1/geocode", () => {
  it("resolves an address however the user spells it", async () => {
    const { instance, headers, close } = await app();
    // The register holds "Jurowiecka 1" in "Białystok"; none of these is that string.
    for (const q of [
      "Jurowiecka 1, Białystok",
      "ul. Jurowiecka 1, Bialystok",
      "Bialystok Jurowiecka 1",
      "jurowiecka 1",
    ]) {
      const res = await instance.inject({ url: `/v1/geocode?q=${encodeURIComponent(q)}`, headers });
      expect(res.statusCode, q).toBe(200);
      assertMatchesContract("/v1/geocode", "get", 200, res.json());
      const first = res.json().items[0];
      expect(first?.label, q).toBe("Jurowiecka 1, 15-101 Białystok");
      expect(first?.location, q).toEqual({ lat: 53.136543, lng: 23.163327 });
    }
    await close();
  });

  it("returns nothing for a place that is not an address", async () => {
    const { instance, headers, close } = await app();
    const res = await instance.inject({ url: "/v1/geocode?q=dom", headers });
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toEqual([]);
    await close();
  });

  it("rejects a query too short to mean anything", async () => {
    const { instance, headers, close } = await app();
    expect((await instance.inject({ url: "/v1/geocode?q=a", headers })).statusCode).toBe(400);
    expect((await instance.inject({ url: "/v1/geocode", headers })).statusCode).toBe(400);
    await close();
  });

  it("needs a session", async () => {
    const { instance, close } = await app();
    expect((await instance.inject({ url: "/v1/geocode?q=Jurowiecka" })).statusCode).toBe(401);
    await close();
  });
});

describe("addressLabel", () => {
  const base = {
    city: "Nowa Wieś",
    street: null,
    number: "1",
    postalCode: "16-421",
    location: { lat: 0, lng: 0 },
  };

  it("names the gmina only when it differs from the locality", () => {
    // Dozens of Polish villages share a name, so without the gmina the choice is a coin flip.
    expect(addressLabel(base, "Suwałki")).toBe("1, 16-421 Nowa Wieś (gm. Suwałki)");
    expect(addressLabel({ ...base, city: "Białystok" }, "Białystok")).toBe("1, 16-421 Białystok");
    expect(addressLabel(base, null)).toBe("1, 16-421 Nowa Wieś");
  });

  it("drops the parts an address does not have", () => {
    expect(addressLabel({ ...base, street: "Jurowiecka", city: "Białystok", postalCode: "15-101" })).toBe(
      "Jurowiecka 1, 15-101 Białystok",
    );
    expect(addressLabel({ ...base, street: "Jurowiecka", postalCode: null })).toBe("Jurowiecka 1, Nowa Wieś");
  });
});
