import type { BottleMapModule } from "../../context";
import { fakeGeocoder } from "./fake";
import { prgGeocoder } from "./prg";
import { registerGeocodingRoutes } from "./routes";
import type { Geocoder } from "./types";

export type { Geocoder, GeocodeResult } from "./types";
export { addressLabel } from "./types";
export { prgGeocoder } from "./prg";
export { fakeGeocoder } from "./fake";

export interface GeocodingDeps {
  geocoder?: Geocoder;
}

/**
 * Turns typed text into a point, so "where are you setting out from?" can be answered for any
 * address in Poland and not only where a bottle machine already stands.
 *
 * GEOCODER=prg (default) reads the state address register held in Postgres; GEOCODER=fake
 * serves a handful of sample addresses so the app runs before the import has been done.
 */
export function createGeocodingModule(deps: GeocodingDeps = {}): BottleMapModule {
  let geocoder: Geocoder | undefined;

  return {
    name: "geocoding",

    async init(ctx) {
      geocoder = deps.geocoder ?? (ctx.config.GEOCODER === "fake" ? fakeGeocoder() : prgGeocoder(ctx.sql));
      ctx.log.info({ geocoder: ctx.config.GEOCODER }, "geocoder selected");
      if (ctx.config.GEOCODER === "prg") {
        // An empty table is the normal state of a fresh clone and makes every search look
        // broken, so say so once at startup instead of returning silent empty results.
        const n = await geocoder.count().catch(() => 0);
        if (n === 0) {
          ctx.log.warn(
            "address_points is empty — run infra/prg/import.sh to load the PRG register, or set GEOCODER=fake",
          );
        } else {
          ctx.log.info({ addressPoints: n }, "PRG address points available");
        }
      }
    },

    async readRoutes(app) {
      if (geocoder) registerGeocodingRoutes(app, geocoder);
    },
  };
}

export const geocodingModule: BottleMapModule = createGeocodingModule();
