/**
 * Hand-off between the demo API (`./server`, loaded only when `VITE_DEMO=1`) and the map, which
 * reads store points from GeoJSON instead of the API's vector tiles in demo mode.
 */

export interface DemoStoreProps {
  storeId: string;
  machineId: string;
  machineIds: string;
  accepts: string;
  open24h: boolean;
}

export interface DemoStoresGeoJson {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: DemoStoreProps;
  }[];
}

let storesGeoJson: DemoStoresGeoJson | null = null;

export function setDemoStoresGeoJson(data: DemoStoresGeoJson): void {
  storesGeoJson = data;
}

export function getDemoStoresGeoJson(): DemoStoresGeoJson | null {
  return storesGeoJson;
}
