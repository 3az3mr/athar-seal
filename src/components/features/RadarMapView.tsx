import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import type { RadarTraceItem } from '../../types/trace.ts';
import { formatDistanceArabic } from '../../utils/geo.ts';
import { tokens } from '../../theme/tokens.ts';

export interface RadarMapViewProps {
  items: RadarTraceItem[];
  onSelectTrace: (traceId: string) => void;
}

const SIZE = 240;
const CENTER = SIZE / 2;
const MAX_PLOT_RADIUS = 96;

/**
 * Pure SVG geospatial proximity radar (zero Google Maps API key required).
 * Renders cleanly on iOS, Android, Expo Go, and Web while respecting tokens.
 */
export function RadarMapView({ items, onSelectTrace }: RadarMapViewProps) {
  const unlockedCount = items.filter((i) => i.isUnlockedByProximity).length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>رادار القرب الحي</Text>
        <Text style={styles.counter}>
          {unlockedCount} / {items.length} متاح
        </Text>
      </View>

      <View style={styles.svgWrap}>
        <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
          <Circle
            cx={CENTER}
            cy={CENTER}
            r={MAX_PLOT_RADIUS}
            fill="none"
            stroke={tokens.colors.border}
            strokeDasharray="4 4"
          />
          <Circle
            cx={CENTER}
            cy={CENTER}
            r={MAX_PLOT_RADIUS * 0.66}
            fill="none"
            stroke={tokens.colors.border}
            strokeDasharray="4 4"
          />
          <Circle
            cx={CENTER}
            cy={CENTER}
            r={MAX_PLOT_RADIUS * 0.33}
            fill="none"
            stroke={tokens.colors.borderStrong}
          />
          <Line
            x1={CENTER - MAX_PLOT_RADIUS}
            y1={CENTER}
            x2={CENTER + MAX_PLOT_RADIUS}
            y2={CENTER}
            stroke={tokens.colors.border}
          />
          <Line
            x1={CENTER}
            y1={CENTER - MAX_PLOT_RADIUS}
            x2={CENTER}
            y2={CENTER + MAX_PLOT_RADIUS}
            stroke={tokens.colors.border}
          />

          {items.slice(0, 12).map((item, idx) => {
            const clamped = Math.min(MAX_PLOT_RADIUS - 12, Math.max(18, item.distanceMeters * 0.78));
            const angle = idx * 1.95 - 0.8;
            const px = CENTER + Math.cos(angle) * clamped;
            const py = CENTER + Math.sin(angle) * clamped;
            const color = item.isUnlockedByProximity
              ? tokens.colors.verified
              : tokens.colors.warning;

            return (
              <G key={item.trace.id} onPress={() => onSelectTrace(item.trace.id)}>
                <Circle cx={px} cy={py} r={12} fill={color} fillOpacity={0.18} stroke={color} strokeWidth={1.5} />
                <Circle cx={px} cy={py} r={4} fill={color} />
                <SvgText
                  x={px}
                  y={py - 16}
                  textAnchor="middle"
                  fill={tokens.colors.textPrimary}
                  fontSize="12"
                >
                  {formatDistanceArabic(item.distanceMeters)}
                </SvgText>
              </G>
            );
          })}

          <Circle
            cx={CENTER}
            cy={CENTER}
            r={12}
            fill={tokens.colors.accent}
            fillOpacity={0.22}
          />
          <Circle cx={CENTER} cy={CENTER} r={5} fill={tokens.colors.accent} />
        </Svg>
      </View>

      <Text style={styles.caption}>
        اضغط على أي نقطة داخل الرادار لفتح تفاصيل الأثر. الأخضر متاح الآن، والأصفر مقفول حتى تقترب.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: tokens.radius.lg,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.surface,
    padding: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...tokens.typography.title,
    color: tokens.colors.textPrimary,
  },
  counter: {
    ...tokens.typography.mono,
    color: tokens.colors.verified,
  },
  svgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.xs,
  },
  caption: {
    ...tokens.typography.caption,
    color: tokens.colors.textMuted,
    textAlign: 'center',
  },
});
