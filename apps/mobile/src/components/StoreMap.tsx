import type { LatLng } from "@bottlemap/contracts";
import {
  Camera,
  CircleLayer,
  MapView,
  MarkerView,
  UserLocation,
  VectorSource,
  type CameraRef,
  type Expression,
} from "@maplibre/maplibre-react-native";
import { Icon, Text, useTheme } from "@bottlemap/ui-native";
import React, { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { config } from "../config";
import { mapFilterExpression, type FilterKey } from "../lib/filters";
import { statusColorExpression, workingMachineIds, type FeedIndex } from "../lib/statusFeed";

export interface MapSelection {
  storeId: string;
  machineId?: string;
  location: LatLng;
  walkMin?: number;
}

export interface StoreMapHandle {
  flyTo: (p: LatLng, zoom?: number) => void;
}

export interface StoreMapProps {
  initialCenter: LatLng;
  feed: FeedIndex;
  filters: readonly FilterKey[];
  selected: MapSelection | null;
  showUser: boolean;
  onSelect?: (s: MapSelection) => void;
  /** Non-interactive preview (details screen header). */
  preview?: boolean;
}

/** Tile feature properties expected in `/tiles/stores/{z}/{x}/{y}.mvt`, source layer "stores". */
interface StoreTileProps {
  storeId?: string;
  machineId?: string;
}

/**
 * MapLibre map: PMTiles basemap style (light/dark) + store points from the CDN vector tiles,
 * colored by joining the polled status feed on `machineId` (spec store-map "Map tiles from the CDN").
 */
export const StoreMap = forwardRef<StoreMapHandle, StoreMapProps>(function StoreMap(
  { initialCenter, feed, filters, selected, showUser, onSelect, preview },
  ref,
) {
  const theme = useTheme();
  const { colors } = theme;
  const camera = useRef<CameraRef>(null);

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom = 15) =>
      camera.current?.setCamera({
        centerCoordinate: [p.lng, p.lat],
        zoomLevel: zoom,
        animationDuration: 600,
        animationMode: "flyTo",
      }),
  }));

  const statusColors = useMemo(
    () => ({ WORKING: colors.success, FULL: colors.warning, BROKEN: colors.danger, UNKNOWN: colors.subtle }),
    [colors],
  );
  const circleColor = useMemo(() => statusColorExpression(feed, statusColors), [feed, statusColors]);
  const filter = useMemo(
    () => mapFilterExpression(filters, filters.includes("works_now") ? workingMachineIds(feed) : []),
    [filters, feed],
  );

  return (
    <MapView
      style={StyleSheet.absoluteFill}
      mapStyle={config.mapStyleUrl(theme.name)}
      logoEnabled={false}
      attributionEnabled
      attributionPosition={{ top: 8, left: 8 }}
      compassEnabled={false}
      pitchEnabled={false}
      rotateEnabled={!preview}
      scrollEnabled={!preview}
      zoomEnabled={!preview}
    >
      <Camera
        ref={camera}
        defaultSettings={{
          centerCoordinate: [initialCenter.lng, initialCenter.lat],
          zoomLevel: preview ? 16 : 14,
        }}
      />
      {showUser ? <UserLocation visible /> : null}
      <VectorSource
        id="stores"
        tileUrlTemplates={[config.storeTilesUrl]}
        minZoomLevel={6}
        maxZoomLevel={14}
        hitbox={{ width: 24, height: 24 }}
        onPress={(e) => {
          const f = e.features[0];
          const props = (f?.properties ?? {}) as StoreTileProps;
          if (!f || !props.storeId || f.geometry.type !== "Point") return;
          const [lng, lat] = f.geometry.coordinates;
          if (lng == null || lat == null) return;
          onSelect?.({ storeId: props.storeId, machineId: props.machineId, location: { lat, lng } });
        }}
      >
        <CircleLayer
          id="store-points"
          sourceLayerID="stores"
          filter={filter as unknown as Expression | undefined}
          style={{
            circleColor: circleColor as unknown as string,
            circleRadius: ["interpolate", ["linear"], ["zoom"], 8, 3, 14, 7, 17, 10],
            circleStrokeColor: colors.surface,
            circleStrokeWidth: 2,
          }}
        />
      </VectorSource>
      {selected ? (
        <MarkerView coordinate={[selected.location.lng, selected.location.lat]} anchor={{ x: 0.5, y: 0.5 }}>
          <SelectedPin walkMin={selected.walkMin} />
        </MarkerView>
      ) : null}
    </MapView>
  );
});

/** Selected store callout: "żabka · ⚡ 2 min" pill (brand as text, no logo artwork). */
function SelectedPin({ walkMin }: { walkMin?: number }) {
  const { colors, radius } = useTheme();
  return (
    <View
      accessibilityLabel={walkMin != null ? `Wybrany sklep, ${walkMin} min pieszo` : "Wybrany sklep"}
      style={[
        styles.pin,
        { backgroundColor: colors.accent, borderColor: colors.surface, borderRadius: radius.pill },
      ]}
    >
      <Text variant="headline" weight="bold" tint={colors.accentText}>
        żabka
      </Text>
      {walkMin != null ? (
        <View style={[styles.walk, { backgroundColor: colors.surface, borderRadius: radius.pill }]}>
          <Icon name="navigate" size={10} color={colors.accent} />
          <Text variant="caption" weight="bold" color="accent">
            {walkMin} min
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pin: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 4,
    borderWidth: 3,
  },
  walk: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3 },
});
