import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { AppIcon } from './AppIcon';
import { IconName } from '../widgets/widgetIcons';
import { useTheme } from '../theme/ThemeContext';

export interface ScreenHeaderProps {
  icon: IconName;
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
  containerStyle?: ViewStyle;
}

const screenThemeColors: Partial<Record<IconName, { color: string; bg: string; shadow: string }>> = {
  calendar: { color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.15)', shadow: '#38BDF8' },
  household: { color: '#FB923C', bg: 'rgba(251, 146, 60, 0.15)', shadow: '#FB923C' },
  inbox: { color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.15)', shadow: '#FBBF24' },
  cart: { color: '#10B981', bg: 'rgba(16, 185, 129, 0.15)', shadow: '#10B981' },
  kitchen: { color: '#34D399', bg: 'rgba(52, 211, 153, 0.15)', shadow: '#34D399' },
};

/**
 * Единый компонент шапки экрана приложения Duda.
 * Обеспечивает строгое вертикальное выравнивание векторной SVG-иконки
 * и заголовка, поддержку подзаголовка и правого блока действий (кнопки/бейджи),
 * а также цветную тень и акцентную подсветку для очевидного индикатора экрана.
 */
export function ScreenHeader({
  icon,
  title,
  subtitle,
  rightElement,
  containerStyle,
}: ScreenHeaderProps) {
  const theme = screenThemeColors[icon];
  const { colors } = useTheme();

  return (
    <View style={[styles.header, containerStyle]}>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <View
            style={[
              styles.iconWrapper,
              theme && {
                backgroundColor: theme.bg,
                shadowColor: theme.shadow,
                borderColor: theme.color + '40',
              },
            ]}
          >
            <AppIcon name={icon} size={22} color={theme?.color} />
          </View>
          <Text style={[styles.titleText, { color: colors.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {rightElement ? <View style={styles.rightSlot}>{rightElement}</View> : null}
      </View>
      {subtitle ? (
        <Text style={[styles.subtitleText, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    marginRight: 8,
  },
  iconWrapper: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  titleText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#F8FAFC',
    includeFontPadding: false,
  },
  subtitleText: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 3,
  },
  rightSlot: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
