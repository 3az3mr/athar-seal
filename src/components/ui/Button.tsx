import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { tokens } from '../../theme/tokens.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<PressableProps, 'style'> {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  variant = 'primary',
  loading = false,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        variantStyles[variant],
        pressed && !isDisabled ? styles.pressed : null,
        isDisabled ? styles.disabled : null,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' ? tokens.colors.accentTextOnFill : tokens.colors.textPrimary}
        />
      ) : null}
      <Text style={[styles.label, labelStyles[variant]]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: tokens.controlHeight,
    minWidth: tokens.touchTargetMin,
    paddingHorizontal: tokens.spacing.lg,
    borderRadius: tokens.radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.86,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    ...tokens.typography.title,
    fontSize: 15,
  },
});

const variantStyles = StyleSheet.create({
  primary: {
    backgroundColor: tokens.colors.accent,
    borderColor: tokens.colors.accent,
  },
  secondary: {
    backgroundColor: tokens.colors.surfaceRaised,
    borderColor: tokens.colors.borderStrong,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderColor: tokens.colors.border,
  },
  danger: {
    backgroundColor: tokens.colors.dangerSubtle,
    borderColor: tokens.colors.danger,
  },
});

const labelStyles = StyleSheet.create({
  primary: {
    color: tokens.colors.accentTextOnFill,
  },
  secondary: {
    color: tokens.colors.textPrimary,
  },
  ghost: {
    color: tokens.colors.textSecondary,
  },
  danger: {
    color: tokens.colors.danger,
  },
});
