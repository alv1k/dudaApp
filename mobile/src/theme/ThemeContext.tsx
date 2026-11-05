import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Appearance, ColorSchemeName } from 'react-native';
import { LocalStorage } from '../api/storage';
import { updateAppWidgets } from '../api/widgetSync';

export type ThemePreference = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

export interface AppColors {
  isDark: boolean;
  bg: string;              // Основной фон экрана
  headerBg: string;        // Верхняя панель, нижний бар
  cardBg: string;          // Карточки задач, элементов
  cardBgSubtle: string;    // Строки, неактивные плашки
  cardBorder: string;      // Рамки карточек
  inputBg: string;         // Поля ввода
  inputBorder: string;     // Рамки полей ввода
  textPrimary: string;     // Главный заголовок и текст
  textSecondary: string;   // Подзаголовки, иконки
  textMuted: string;       // Выполненные, пустые состояния
  borderDivider: string;   // Линии разделителей
  statusBarStyle: 'light-content' | 'dark-content';
}

export const darkColors: AppColors = {
  isDark: true,
  bg: '#0B0F19',
  headerBg: '#0F172A',
  cardBg: '#1E293B',
  cardBgSubtle: '#1E293B80',
  cardBorder: '#334155',
  inputBg: '#1E293B',
  inputBorder: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  borderDivider: '#1E293B',
  statusBarStyle: 'light-content',
};

export const lightColors: AppColors = {
  isDark: false,
  bg: '#F8FAFC',
  headerBg: '#FFFFFF',
  cardBg: '#FFFFFF',
  cardBgSubtle: '#F1F5F9',
  cardBorder: '#CBD5E1',
  inputBg: '#F1F5F9',
  inputBorder: '#CBD5E1',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  borderDivider: '#E2E8F0',
  statusBarStyle: 'dark-content',
};

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemScheme?: ColorSchemeName
): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  // По умолчанию системная
  const scheme = systemScheme ?? Appearance.getColorScheme();
  return scheme === 'light' ? 'light' : 'dark';
}

interface ThemeContextType {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  colors: AppColors;
  systemScheme: ResolvedTheme;
  setThemePreference: (pref: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType>({
  themePreference: 'system',
  resolvedTheme: 'dark',
  colors: darkColors,
  systemScheme: 'dark',
  setThemePreference: async () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>('system');
  const [systemScheme, setSystemScheme] = useState<ResolvedTheme>(
    Appearance.getColorScheme() === 'light' ? 'light' : 'dark'
  );

  useEffect(() => {
    // 1. Загружаем сохраненную настройку (по умолчанию 'system')
    LocalStorage.getThemePreference().then((pref) => {
      setThemePreferenceState(pref);
    });

    // 2. Подписываемся на смену темы в операционной системе Android
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      const newSys: ResolvedTheme = colorScheme === 'light' ? 'light' : 'dark';
      setSystemScheme(newSys);
      // Если пользователь выбрал Системную тему, обновляем виджеты на рабочем столе
      LocalStorage.getThemePreference().then((pref) => {
        if (pref === 'system') {
          updateAppWidgets();
        }
      });
    });

    return () => sub.remove();
  }, []);

  const resolvedTheme = resolveEffectiveTheme(themePreference, systemScheme);
  const colors = resolvedTheme === 'light' ? lightColors : darkColors;

  const setThemePreference = async (pref: ThemePreference) => {
    setThemePreferenceState(pref);
    await LocalStorage.setThemePreference(pref);
    // Мгновенно обновляем виджеты на рабочем столе
    await updateAppWidgets();
  };

  return (
    <ThemeContext.Provider
      value={{
        themePreference,
        resolvedTheme,
        colors,
        systemScheme,
        setThemePreference,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

