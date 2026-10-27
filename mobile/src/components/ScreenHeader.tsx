import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { AppIcon } from './AppIcon';
import { IconName } from '../widgets/widgetIcons';

export interface ScreenHeaderProps {
  icon: IconName;
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
  containerStyle?: ViewStyle;
}

/**
 * Единый компонент шапки экрана приложения Duda.
 * Обеспечивает строгое вертикальное выравнивание векторной SVG-иконки
 * и заголовка, поддержку подзаголовка и правого блока действий (кнопки/бейджи).
 */
export function ScreenHeader({
  icon,
  title,
  subtitle,
  rightElement,
  containerStyle,
}: ScreenHeaderProps) {
  return (
    <View style={[styles.header, containerStyle]}>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <AppIcon name={icon} size={22} style={styles.icon} />
          <Text style={styles.titleText} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {rightElement ? <View style={styles.rightSlot}>{rightElement}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitleText}>{subtitle}</Text> : null}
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
  icon: {
    marginRight: 8,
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
