/**
 * Single semantic design token system for Athar Seal (RAW TRACE).
 * Follows ui-ux-pro-max + ui-review coherence laws:
 * - One accent color (amber seal gold) + neutral slate surfaces
 * - Semantic colors ONLY for integrity/severity states (never decorative hues)
 * - One soft radius personality with nested-radius progression
 * - 4pt/8pt spacing scale and >=44px touch targets
 */

export const tokens = {
  colors: {
    background: '#0B0F17',
    surface: '#121826',
    surfaceRaised: '#1A2233',
    border: '#253046',
    borderStrong: '#33415B',

    textPrimary: '#F8FAFC',
    textSecondary: '#A8B5C8',
    textMuted: '#7888A1',

    // Single interactive accent (Seal Amber)
    accent: '#F59E0B',
    accentPressed: '#D97706',
    accentSubtle: 'rgba(245, 158, 11, 0.14)',
    accentTextOnFill: '#0B0F17',

    // Semantic status colors (severity only)
    verified: '#10B981',
    verifiedSubtle: 'rgba(16, 185, 129, 0.14)',
    danger: '#EF4444',
    dangerSubtle: 'rgba(239, 68, 68, 0.14)',
    warning: '#F59E0B',
    warningSubtle: 'rgba(245, 158, 11, 0.14)',
    neutralBadge: '#1E293B',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  radius: {
    // Nested-radius law: inner = outer - padding (16 - 4 = 12, 16 - 8 = 8)
    sm: 8,
    md: 12,
    lg: 16,
    pill: 999,
  },
  typography: {
    display: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
    heading: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
    title: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
    body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
    caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
    mono: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const, fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  },
  touchTargetMin: 44,
  controlHeight: 48,
} as const;

export type Tokens = typeof tokens;
