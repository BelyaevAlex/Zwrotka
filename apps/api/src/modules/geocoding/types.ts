import type { LatLng } from "@bottlemap/domain";

/** One address the user could have meant. */
export interface GeocodeResult {
  /** Single line as a person would write it: "Jurowiecka 1, 15-101 Białystok". */
  label: string;
  city: string;
  /** Null for addresses in localities that have no named streets. */
  street: string | null;
  number: string;
  postalCode: string | null;
  location: LatLng;
}

export interface Geocoder {
  /** Addresses matching free text, best match first. Empty when nothing is close enough. */
  search(q: string, limit: number): Promise<GeocodeResult[]>;
  /** Rows available to search; 0 means the PRG import has not been run. */
  count(): Promise<number>;
}

/**
 * "Jurowiecka 1, 15-101 Białystok" — street and postcode are omitted when absent. `commune`
 * is appended as "(gm. …)" only when it differs from the locality, which is what separates the
 * many identically named villages without adding noise to town addresses.
 */
export function addressLabel(r: Omit<GeocodeResult, "label">, commune?: string | null): string {
  const left = [r.street, r.number].filter(Boolean).join(" ");
  const right = [r.postalCode, r.city].filter(Boolean).join(" ");
  const suffix = commune && commune !== r.city ? ` (gm. ${commune})` : "";
  return (left ? `${left}, ${right}` : right) + suffix;
}
