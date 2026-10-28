import { addressTokens } from "../../search/address-text";
import { addressLabel, type Geocoder, type GeocodeResult } from "./types";

/** Enough addresses to exercise the UI without a 7 M-row import (GEOCODER=fake). */
const SAMPLE: Omit<GeocodeResult, "label">[] = [
  {
    city: "Białystok",
    street: "Jurowiecka",
    number: "1",
    postalCode: "15-101",
    location: { lat: 53.136543, lng: 23.163327 },
  },
  {
    city: "Łódź",
    street: "Piotrkowska",
    number: "112",
    postalCode: "90-926",
    location: { lat: 51.7613, lng: 19.4579 },
  },
  {
    city: "Łódź",
    street: "Gdańska",
    number: "10",
    postalCode: "90-706",
    location: { lat: 51.720029, lng: 19.500995 },
  },
  {
    city: "Warszawa",
    street: "Marszałkowska",
    number: "71",
    postalCode: "00-545",
    location: { lat: 52.2215, lng: 21.0163 },
  },
  {
    city: "Kraków",
    street: "Floriańska",
    number: "3",
    postalCode: "31-019",
    location: { lat: 50.0636, lng: 19.9397 },
  },
];

const withLabel = (a: Omit<GeocodeResult, "label">): GeocodeResult => ({ ...a, label: addressLabel(a) });

/**
 * Same rule as the SQL geocoder: every word of the query has to appear at the start of a word
 * (Postgres `\m`, mirrored here by `\b`), so the fake cannot accept queries the real one rejects.
 */
function matches(address: Omit<GeocodeResult, "label">, tokens: readonly string[]): boolean {
  const haystack = deaccent(
    `${address.street ?? ""} ${address.number} ${address.city} ${address.postalCode ?? ""}`.toLowerCase(),
  );
  return tokens.every((t) => new RegExp(`\\b${deaccent(t)}`, "u").test(haystack));
}

/** Mirrors what SQL `bm_unaccent` does, for the Polish letters that actually occur. */
const deaccent = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/ł/g, "l");

export function fakeGeocoder(): Geocoder {
  return {
    async search(q, limit) {
      const tokens = addressTokens(q);
      if (tokens.length === 0) return [];
      return SAMPLE.filter((a) => matches(a, tokens))
        .slice(0, limit)
        .map(withLabel);
    },
    async count() {
      return SAMPLE.length;
    },
  };
}
