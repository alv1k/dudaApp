import { Appearance } from 'react-native';
import { ColorProp } from 'react-native-android-widget';

export type WidgetThemeMode = 'dark' | 'light';
export type ThemePreference = 'system' | 'dark' | 'light';

export interface WidgetThemePalette {
  mode: WidgetThemeMode;
  bg: ColorProp;
  cardBg: ColorProp;
  border: ColorProp;
  divider: ColorProp;
  tabBg: ColorProp;
  tabInactiveText: ColorProp;
  tabActiveTasksBg: ColorProp;
  tabActiveTasksText: ColorProp;
  tabActiveUnallocBg: ColorProp;
  tabActiveUnallocText: ColorProp;
  tabActiveShoppingBg: ColorProp;
  tabActiveShoppingText: ColorProp;
  headerTitle: ColorProp;
  backBtnBg: ColorProp;
  backBtnText: ColorProp;

  // Заголовки секций
  todaySectionTitle: ColorProp;
  unallocSectionTitle: ColorProp;
  shoppingSectionTitle: ColorProp;

  // Элементы списка
  rowBg: ColorProp;
  textItem: ColorProp;
  textUnalloc: ColorProp;
  textCompleted: ColorProp;
  emptyText: ColorProp;

  // Чекбоксы
  taskUncheckedSvg: string;

  // QuickCapture widget
  quickCardBg: ColorProp;
  quickBorder: ColorProp;
  quickTextBtnBg: ColorProp;
  quickPencilIcon: string;
  quickVoiceBtnBg: ColorProp;
  quickMicIcon: string;
}

export const DARK_WIDGET_THEME: WidgetThemePalette = {
  mode: 'dark',
  bg: '#0B0F19',
  cardBg: '#0B0F19',
  border: '#334155',
  divider: '#1E293B',
  tabBg: '#1E293B',
  tabInactiveText: '#94A3B8',
  tabActiveTasksBg: '#1E3A8A',
  tabActiveTasksText: '#60A5FA',
  tabActiveUnallocBg: '#78350F',
  tabActiveUnallocText: '#FBBF24',
  tabActiveShoppingBg: '#064E3B',
  tabActiveShoppingText: '#34D399',
  headerTitle: '#F8FAFC',
  backBtnBg: '#2563EB',
  backBtnText: '#FFFFFF',

  todaySectionTitle: '#60A5FA',
  unallocSectionTitle: '#FBBF24',
  shoppingSectionTitle: '#34D399',

  rowBg: '#1E293B50',
  textItem: '#F1F5F9',
  textUnalloc: '#FEF08A',
  textCompleted: '#64748B',
  emptyText: '#64748B',

  taskUncheckedSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#1E293B" stroke="#475569" stroke-width="2" />
  </svg>`,

  quickCardBg: '#0F172A',
  quickBorder: '#334155',
  quickTextBtnBg: '#1E293B',
  quickPencilIcon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#E2E8F0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
  </svg>`,
  quickVoiceBtnBg: '#2563EB',
  quickMicIcon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#FFFFFF" fill-opacity="0.3" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="23" />
    <line x1="8" y1="23" x2="16" y2="23" />
  </svg>`,
};

export const LIGHT_WIDGET_THEME: WidgetThemePalette = {
  mode: 'light',
  bg: '#F8FAFC',
  cardBg: '#FFFFFF',
  border: '#CBD5E1',
  divider: '#E2E8F0',
  tabBg: '#F1F5F9',
  tabInactiveText: '#64748B',
  tabActiveTasksBg: '#DBEAFE',
  tabActiveTasksText: '#1D4ED8',
  tabActiveUnallocBg: '#FEF3C7',
  tabActiveUnallocText: '#B45309',
  tabActiveShoppingBg: '#D1FAE5',
  tabActiveShoppingText: '#047857',
  headerTitle: '#0F172A',
  backBtnBg: '#2563EB',
  backBtnText: '#FFFFFF',

  todaySectionTitle: '#2563EB',
  unallocSectionTitle: '#D97706',
  shoppingSectionTitle: '#059669',

  rowBg: '#F1F5F9',
  textItem: '#0F172A',
  textUnalloc: '#92400E',
  textCompleted: '#94A3B8',
  emptyText: '#64748B',

  taskUncheckedSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2" />
  </svg>`,

  quickCardBg: '#FFFFFF',
  quickBorder: '#CBD5E1',
  quickTextBtnBg: '#F1F5F9',
  quickPencilIcon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
  </svg>`,
  quickVoiceBtnBg: '#2563EB',
  quickMicIcon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#FFFFFF" fill-opacity="0.3" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="23" />
    <line x1="8" y1="23" x2="16" y2="23" />
  </svg>`,
};

export function getEffectiveWidgetTheme(
  theme?: ThemePreference | WidgetThemeMode
): WidgetThemeMode {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  // По умолчанию системная тема
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
}

export function getWidgetThemePalette(
  theme?: ThemePreference | WidgetThemeMode
): WidgetThemePalette {
  const effective = getEffectiveWidgetTheme(theme);
  return effective === 'light' ? LIGHT_WIDGET_THEME : DARK_WIDGET_THEME;
}
