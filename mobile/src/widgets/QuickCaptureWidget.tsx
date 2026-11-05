import React from 'react';
import { FlexWidget, SvgWidget } from 'react-native-android-widget';
import { WidgetThemeMode, getWidgetThemePalette } from './widgetThemes';

interface QuickCaptureWidgetProps {
  pendingCount?: number;
  theme?: WidgetThemeMode;
}

/**
 * Виджет рабочего стола Android: "Быстрый ввод" (2 ячейки по горизонтали: 2x1)
 * Содержит 2 интерактивные кнопки с векторными иконками:
 * - 1-я ячейка: Текстовая запись (карандаш)
 * - 2-я ячейка: Мгновенная голосовая запись (микрофон)
 * Поддерживает тёмную ('dark') и светлую ('light') темы.
 */
export function QuickCaptureWidget(props: QuickCaptureWidgetProps = {}) {
  const palette = getWidgetThemePalette(props.theme);

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        paddingHorizontal: 8,
        paddingVertical: 8,
      }}
    >
      <FlexWidget
        style={{
          height: 'match_parent',
          width: 'match_parent',
          backgroundColor: palette.quickCardBg,
          borderRadius: 3,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: palette.quickBorder,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 4,
        }}
      >
        {/* 1-я ячейка: Текстовая заметка */}
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'duda://quick-text' }}
          style={{
            flex: 1,
            height: 'match_parent',
            backgroundColor: palette.quickTextBtnBg,
            borderRadius: 3,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 2,
          }}
        >
          <SvgWidget
            svg={palette.quickPencilIcon}
            style={{
              width: 22,
              height: 22,
            }}
          />
        </FlexWidget>

        {/* 2-я ячейка: Голосовая запись */}
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'duda://quick-voice' }}
          style={{
            flex: 1,
            height: 'match_parent',
            backgroundColor: palette.quickVoiceBtnBg,
            borderRadius: 3,
            overflow: 'hidden',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: 2,
          }}
        >
          <SvgWidget
            svg={palette.quickMicIcon}
            style={{
              width: 22,
              height: 22,
            }}
          />
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  );
}
