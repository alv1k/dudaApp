import React from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { WidgetIcons, IconName } from '../widgets/widgetIcons';

export interface AppIconProps {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Универсальный компонент векторных SVG-иконок для интерфейса Duda.
 * Использует нативную библиотеку react-native-svg (SvgXml) для чёткого
 * отображения без пикселизации и эмодзи-зависимостей операционной системы.
 */
export function AppIcon({ name, size = 20, color, style }: AppIconProps) {
  let xml = WidgetIcons[name];
  if (!xml) return null;

  if (color) {
    // Если передан цвет, заменим основные stroke и fill для адаптации
    xml = xml
      .replace(/stroke="#[A-Fa-f0-9]{6}"/g, `stroke="${color}"`)
      .replace(/stroke="#[A-Fa-f0-9]{3}"/g, `stroke="${color}"`);
  }

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}
