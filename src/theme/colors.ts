/**
 * Shared Kora visual tokens (pitch-black, obsidian, neon violet-magenta).
 * Zero warm/yellowish tints.
 */
export const COLORS = {
  bg: '#000000',
  surface: '#0D0D0F',
  surfaceElevated: '#121215',
  surfaceCard: '#141417',
  border: 'rgba(255, 255, 255, 0.08)',
  borderSubtle: 'rgba(255, 255, 255, 0.14)',
  borderActive: 'rgba(217, 70, 239, 0.50)',
  accentDeep: '#9D1C8F',
  accent: '#D946EF',
  accentLight: '#E879F9',
  accentLavender: '#C084FC',
  accentPearl: '#F5D0FE',
  liveDot: '#2DD4BF',
  // Legacy semantic aliases mapped to the new cool violet-magenta / teal system
  emerald: '#D946EF',
  emeraldLight: '#E879F9',
  emeraldDark: '#9D1C8F',
  textPrimary: '#FFFFFF',
  textSecondary: '#E4E4E7',
  textMuted: '#A1A1AA',
  textSubtle: '#8E8E93',
  timelineDot: '#3F3F46',
  coolWarn: '#C084FC',
  danger: '#FB7185',
} as const;
