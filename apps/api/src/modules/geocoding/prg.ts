import type { Sql } from "../../db";
import { addressRegexes, addressTokens } from "../../search/address-text";
import { addressLabel, type Geocoder, type GeocodeResult } from "./types";

interface Row {
  city: string;
  commune: string | null;
  street: string | null;
  number: string;
  postalCode: string | null;
  lat: number;
  lng: number;
}

const toResult = (r: Row): GeocodeResult => {
  const fields = {
    city: r.city,
    street: r.street,
    number: r.number,
    postalCode: r.postalCode,
    location: { lat: r.lat, lng: r.lng },
  };
  // Hundreds of Polish villages share a name, so the gmina goes into the label to tell them
  // apart. In a town it repeats the city name and is left out.
  return { ...fields, label: addressLabel(fields, r.commune) };
};

/**
 * How many matches are ranked. A specific address matches a handful of rows, but a single
 * common word like "dom" matches ~95 000, and scoring all of them costs hundreds of
 * milliseconds for an answer that is arbitrary either way. Capping bounds the worst case
 * (~380 ms down to ~16 ms); the cost is that a one-word query ranks an arbitrary slice.
 */
const CANDIDATES = 500;

/**
 * Geocoder over the PRG address points held in Postgres (migration 0700, loaded by
 * infra/prg/import.sh).
 *
 * Every word of the query has to appear, which is what makes word order and a trailing city
 * harmless; ranking is then by trigram similarity so the closest spelling wins and a typo still
 * finds something. Shorter rows break ties, so "Gdańska 1" outranks "Gdańska 100" for "Gdańska 1".
 */
export function prgGeocoder(sql: Sql): Geocoder {
  return {
    async search(q, limit) {
      const tokens = addressTokens(q);
      if (tokens.length === 0) return [];
      // One ANDed condition per word rather than a pattern list: this is the form the GIN
      // trigram index serves as a bitmap AND. Matching a list with `ilike all (…)` cannot use
      // the index at all and scans every row (~2.7 s against ~13 ms).
      //
      // bm_unaccent on the pattern too, or a query written with diacritics would be compared
      // against the unaccented search_text and find nothing. It is immutable, so the planner
      // still folds it to a constant and keeps the index scan.
      const where = addressRegexes(tokens)
        .map((re) => sql`search_text ~* bm_unaccent(${re})`)
        .reduce((acc, cond) => sql`${acc} and ${cond}`);
      const needle = tokens.join(" ");
      const rows = await sql<Row[]>`
        with candidates as (
          select city, commune, street, number, postal_code, location, search_text
          from address_points
          where ${where}
          limit ${CANDIDATES}
        )
        select
          city, commune, street, number, postal_code,
          ST_Y(location::geometry) as lat,
          ST_X(location::geometry) as lng
        from candidates
        order by similarity(search_text, bm_unaccent(lower(${needle}))) desc,
                 length(search_text) asc,
                 city asc
        limit ${limit}`;
      return rows.map(toResult);
    },

    async count() {
      const [row] = await sql<{ n: number }[]>`select count(*)::int as n from address_points`;
      return row?.n ?? 0;
    },
  };
}
