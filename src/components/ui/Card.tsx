import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { tokens } from '../../theme/tokens.ts';

export interface CardProps extends ViewProps {
  raised?: boolean;
}

export function Card({ raised = false, style, ...rest }: CardProps) {
  return (
    <View
      style={[
        styles.card,
        raised ? styles.raised : styles.default,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.lg,
    borderWidth: 1,
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  default: {
    backgroundColor: tokens.colors.surface,
    borderColor: tokens.colors.border,
  },
  raised: {
    backgroundColor: tokens.colors.surfaceRaised,
    borderColor: tokens.colors.borderStrong,
  },
});
