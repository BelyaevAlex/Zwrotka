import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface ChartBar {
  /** Height as a fraction 0–1. */
  value: number;
  color: string;
}

export interface BarChart24hProps {
  bars: ChartBar[];
  /** Axis labels spread evenly under the chart (e.g. 00:00 … teraz). */
  labels: string[];
  height?: number;
  accessibilityLabel?: string;
}

const MIN_FRACTION = 0.45;

/** "Ostatnie 24 h" bar chart: one rounded bar per hour, colored by the dominant status. */
export function BarChart24h({ bars, labels, height = 32, accessibilityLabel }: BarChart24hProps) {
  const { spacing } = useTheme();
  const [width, setWidth] = React.useState(0);
  const n = Math.max(bars.length, 1);
  const gap = 3;
  const barW = width > 0 ? Math.max(2, (width - gap * (n - 1)) / n) : 0;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {bars.map((b, i) => {
              const frac = MIN_FRACTION + (1 - MIN_FRACTION) * Math.min(1, Math.max(0, b.value));
              const h = height * frac;
              return (
                <Rect
                  key={i}
                  x={i * (barW + gap)}
                  y={height - h}
                  width={barW}
                  height={h}
                  rx={Math.min(3, barW / 2)}
                  fill={b.color}
                />
              );
            })}
          </Svg>
        ) : null}
      </View>
      <View style={[styles.labels, { marginTop: spacing.sm }]}>
        {labels.map((l, i) => (
          <Text key={`${l}-${i}`} variant="caption" color="muted">
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: "row", justifyContent: "space-between" },
});
