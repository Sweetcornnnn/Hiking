import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light';

export const THEME_COLORS = {
  dark: {
    background: '#171310',
    surface: '#211D18',
    surfaceAlt: '#30291F',
    surfaceSubtle: 'rgba(255,248,235,0.055)',
    border: 'rgba(255,248,235,0.09)',
    borderSubtle: 'rgba(255,248,235,0.11)',
    text: '#F4EFE6',
    textSecondary: '#CFC6BA',
    textMuted: '#A99E91',
    textFaint: '#82776B',
    accent: '#D6B978',
    accentSubtle: 'rgba(214,185,120,0.14)',
    accentBorder: 'rgba(214,185,120,0.32)',
    success: '#86B79B',
    successSubtle: 'rgba(134,183,155,0.12)',
    successBorder: 'rgba(134,183,155,0.38)',
    danger: '#E58B82',
    dangerSubtle: 'rgba(229,139,130,0.12)',
    dangerBorder: 'rgba(229,139,130,0.28)',
  },
  light: {
    background: '#F7F1E8',
    surface: '#FFFDF9',
    surfaceAlt: '#F1E8DC',
    surfaceSubtle: '#F3EBDD',
    border: '#DED1C0',
    borderSubtle: '#E9DFD2',
    text: '#28241F',
    textSecondary: '#514A41',
    textMuted: '#74695D',
    textFaint: '#887D71',
    accent: '#8D6424',
    accentSubtle: 'rgba(141,100,36,0.12)',
    accentBorder: 'rgba(141,100,36,0.28)',
    success: '#417A5A',
    successSubtle: 'rgba(65,122,90,0.10)',
    successBorder: 'rgba(65,122,90,0.28)',
    danger: '#B94C4C',
    dangerSubtle: 'rgba(185,76,76,0.1)',
    dangerBorder: 'rgba(185,76,76,0.25)',
  },
} as const;

export type AppThemeColors = (typeof THEME_COLORS)[ThemeMode];

const THEME_STORAGE_KEY = '@saka/theme-mode';

interface ThemeState {
  mode: ThemeMode;
  colors: AppThemeColors;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setMode: (mode: ThemeMode) => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'dark',
  colors: THEME_COLORS.dark,
  hydrated: false,

  hydrate: async () => {
    try {
      const savedMode = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      if (savedMode === 'dark' || savedMode === 'light') {
        set({ mode: savedMode, colors: THEME_COLORS[savedMode] });
      }
    } catch (error) {
      console.warn('[Theme] Could not load saved appearance preference:', error);
    } finally {
      set({ hydrated: true });
    }
  },

  setMode: async (mode) => {
    await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
    set({ mode, colors: THEME_COLORS[mode] });
  },
}));
