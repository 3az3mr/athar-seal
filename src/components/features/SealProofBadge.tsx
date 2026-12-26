import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, CloudOff, ShieldCheck } from 'lucide-react-native';
import { tokens } from '../../theme/tokens.ts';

export type BadgeStatus = 'verified' | 'tampered' | 'pending_outbox';

export interface SealProofBadgeProps {
  status: BadgeStatus;
  label?: string;
}

/**
 * Status color = severity only, always paired with icon + text (never color alone).
 */
export function SealProofBadge({ status, label }: SealProofBadgeProps) {
  const config = (() => {
    switch (status) {
      case 'tampered':
        return {
          text: label ?? 'غير مطابق للبصمة',
          bg: tokens.colors.dangerSubtle,
          fg: tokens.colors.danger,
          Icon: AlertTriangle,
        };
      case 'pending_outbox':
        return {
          text: label ?? 'محفوظ محليًا — بانتظار المزامنة',
          bg: tokens.colors.warningSubtle,
          fg: tokens.colors.warning,
          Icon: CloudOff,
        };
      case 'verified':
      default:
        return {
          text: label ?? 'مختوم بالحضور الحي',
          bg: tokens.colors.verifiedSubtle,
          fg: tokens.colors.verified,
          Icon: ShieldCheck,
        };
    }
  })();

  const IconComponent = config.Icon;

  return (
    <View style={[styles.badge, { backgroundColor: config.bg, borderColor: config.fg }]}>
      <IconComponent size={14} color={config.fg} />
      <Text style={[styles.text, { color: config.fg }]} numberOfLines={1}>
        {config.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.sm,
    borderWidth: 1,
  },
  text: {
    ...tokens.typography.caption,
  },
});
