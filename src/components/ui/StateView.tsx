import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, MapPinOff, SearchX, WifiOff } from 'lucide-react-native';
import { tokens } from '../../theme/tokens.ts';
import { Button } from './Button.tsx';
import { Card } from './Card.tsx';

export type StateViewKind = 'loading' | 'empty' | 'filtered_empty' | 'error' | 'offline' | 'permission_denied';

export interface StateViewProps {
  kind: StateViewKind;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function StateView({ kind, title, message, actionLabel, onAction }: StateViewProps) {
  const icon = (() => {
    switch (kind) {
      case 'loading':
        return <ActivityIndicator size="large" color={tokens.colors.accent} />;
      case 'offline':
        return <WifiOff size={28} color={tokens.colors.warning} />;
      case 'permission_denied':
        return <MapPinOff size={28} color={tokens.colors.danger} />;
      case 'error':
        return <AlertCircle size={28} color={tokens.colors.danger} />;
      case 'filtered_empty':
      case 'empty':
      default:
        return <SearchX size={28} color={tokens.colors.textSecondary} />;
    }
  })();

  return (
    <Card style={styles.container} accessibilityLiveRegion="polite">
      <View style={styles.iconCircle}>{icon}</View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" style={styles.button} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.xxl,
    paddingHorizontal: tokens.spacing.xl,
    gap: tokens.spacing.sm,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: tokens.radius.pill,
    backgroundColor: tokens.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: tokens.spacing.xs,
  },
  title: {
    ...tokens.typography.heading,
    color: tokens.colors.textPrimary,
    textAlign: 'center',
  },
  message: {
    ...tokens.typography.body,
    color: tokens.colors.textSecondary,
    textAlign: 'center',
  },
  button: {
    marginTop: tokens.spacing.md,
    alignSelf: 'stretch',
  },
});
