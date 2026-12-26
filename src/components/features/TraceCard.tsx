import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Lock, MapPin, Mic, Camera, FileText, Unlock } from 'lucide-react-native';
import type { RadarTraceItem, TraceCategory } from '../../types/trace.ts';
import { formatDistanceArabic } from '../../utils/geo.ts';
import { formatShortHash } from '../../utils/sealCrypto.ts';
import { tokens } from '../../theme/tokens.ts';
import { Card } from '../ui/Card.tsx';
import { SealProofBadge } from './SealProofBadge.tsx';

export const CATEGORY_LABELS: Record<TraceCategory, string> = {
  warning: 'تحذير مكان',
  moment: 'لحظة حيّة',
  secret: 'سر المكان',
  witness: 'شهادة حدث',
};

export interface TraceCardProps {
  item: RadarTraceItem;
  onPress: (traceId: string) => void;
}

export function TraceCard({ item, onPress }: TraceCardProps) {
  const { trace, distanceMeters, isUnlockedByProximity } = item;
  const MediaIcon =
    trace.mediaType === 'voice' ? Mic : trace.mediaType === 'photo' ? Camera : FileText;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${trace.title}، على بعد ${formatDistanceArabic(distanceMeters)}`}
      onPress={() => onPress(trace.id)}
      style={({ pressed }) => [pressed ? styles.pressed : null]}
    >
      <Card style={styles.card}>
        <View style={styles.topRow}>
          <SealProofBadge
            status={trace.syncState === 'pending_outbox' ? 'pending_outbox' : 'verified'}
          />
          <View style={styles.distancePill}>
            <MapPin size={13} color={tokens.colors.textSecondary} />
            <Text style={styles.distanceText}>{formatDistanceArabic(distanceMeters)}</Text>
          </View>
        </View>

        <View style={styles.content}>
          <View style={styles.metaRow}>
            <MediaIcon size={14} color={tokens.colors.accent} />
            <Text style={styles.category}>{CATEGORY_LABELS[trace.category]}</Text>
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {trace.title}
          </Text>
          <Text style={styles.teaser} numberOfLines={2}>
            {isUnlockedByProximity ? trace.body : trace.teaser}
          </Text>
        </View>

        <View style={styles.footer}>
          <View style={styles.lockRow}>
            {isUnlockedByProximity ? (
              <Unlock size={14} color={tokens.colors.verified} />
            ) : (
              <Lock size={14} color={tokens.colors.warning} />
            )}
            <Text
              style={[
                styles.lockText,
                { color: isUnlockedByProximity ? tokens.colors.verified : tokens.colors.warning },
              ]}
            >
              {isUnlockedByProximity
                ? 'متاح للفتح الآن'
                : `اقترب لنطاق ${trace.unlockRadiusMeters} م`}
            </Text>
          </View>
          <Text style={styles.hash} numberOfLines={1}>
            {formatShortHash(trace.proof.canonicalHash)}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.9,
  },
  card: {
    gap: tokens.spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.sm,
    backgroundColor: tokens.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: tokens.colors.border,
  },
  distanceText: {
    ...tokens.typography.mono,
    color: tokens.colors.textPrimary,
  },
  content: {
    gap: tokens.spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  category: {
    ...tokens.typography.caption,
    color: tokens.colors.accent,
  },
  title: {
    ...tokens.typography.title,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  teaser: {
    ...tokens.typography.body,
    color: tokens.colors.textSecondary,
    textAlign: 'right',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: tokens.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.border,
    gap: tokens.spacing.sm,
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  lockText: {
    ...tokens.typography.caption,
  },
  hash: {
    ...tokens.typography.mono,
    color: tokens.colors.textMuted,
  },
});
