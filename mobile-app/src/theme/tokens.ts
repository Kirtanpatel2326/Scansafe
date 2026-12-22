export type ThemeMode = 'dark' | 'light';

export interface ScanSafeTheme {
  mode: ThemeMode;
  bgForest: string;
  bgSurfaceDark: string;
  cardSurface: string;
  cardElevated: string;
  borderSubtle: string;
  borderActive: string;
  emeraldPrimary: string;
  emeraldBright: string;
  mintAccent: string;
  softMint: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  safeAccent: string;
  safeBg: string;
  cautionAccent: string;
  cautionBg: string;
  dangerAccent: string;
  dangerBg: string;
  unknownAccent: string;
  unknownBg: string;
}

export const DARK_THEME: ScanSafeTheme = {
  mode: 'dark',
  bgForest: '#040B08',
  bgSurfaceDark: '#090F0C',
  cardSurface: 'rgba(9, 15, 12, 0.92)',
  cardElevated: '#0D2118',
  borderSubtle: 'rgba(16, 185, 129, 0.18)',
  borderActive: 'rgba(16, 185, 129, 0.55)',
  emeraldPrimary: '#059669',
  emeraldBright: '#10B981',
  mintAccent: '#34D399',
  softMint: '#D1FAE5',
  textPrimary: '#FFFFFF',
  textSecondary: '#B3C9BE',
  textMuted: '#7B9488',
  safeAccent: '#10B981',
  safeBg: 'rgba(16, 185, 129, 0.14)',
  cautionAccent: '#F59E0B',
  cautionBg: 'rgba(245, 158, 11, 0.14)',
  dangerAccent: '#EF4444',
  dangerBg: 'rgba(239, 68, 68, 0.15)',
  unknownAccent: '#94A3B8',
  unknownBg: 'rgba(148, 163, 184, 0.14)',
};

export const LIGHT_THEME: ScanSafeTheme = {
  mode: 'light',
  bgForest: '#F6FBF8',
  bgSurfaceDark: '#FFFFFF',
  cardSurface: '#FFFFFF',
  cardElevated: '#ECFDF5',
  borderSubtle: 'rgba(5, 150, 105, 0.16)',
  borderActive: 'rgba(5, 150, 105, 0.45)',
  emeraldPrimary: '#059669',
  emeraldBright: '#047857',
  mintAccent: '#10B981',
  softMint: '#065F46',
  textPrimary: '#04150E',
  textSecondary: '#355245',
  textMuted: '#5C776A',
  safeAccent: '#059669',
  safeBg: 'rgba(5, 150, 105, 0.10)',
  cautionAccent: '#D97706',
  cautionBg: 'rgba(217, 119, 6, 0.12)',
  dangerAccent: '#DC2626',
  dangerBg: 'rgba(220, 38, 38, 0.10)',
  unknownAccent: '#475569',
  unknownBg: 'rgba(71, 85, 105, 0.10)',
};
