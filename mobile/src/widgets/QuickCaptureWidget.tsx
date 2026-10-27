import React from 'react';
import { FlexWidget, SvgWidget } from 'react-native-android-widget';
import { WidgetIcons } from './widgetIcons';

interface QuickCaptureWidgetProps {
  pendingCount?: number;
}

/**
 * Виджет рабочего стола Android: "Быстрый ввод" (2 ячейки по горизонтали: 2x1)
 * Содержит 2 интерактивные кнопки с векторными иконками:
 * - 1-я ячейка: Текстовая запись (карандаш)
 * - 2-я ячейка: Мгновенная голосовая запись (микрофон)
 */
export function QuickCaptureWidget(_props: QuickCaptureWidgetProps = {}) {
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
          backgroundColor: '#0F172A',
          borderRadius: 3,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: '#334155',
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
            backgroundColor: '#1E293B',
            borderRadius: 3,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 2,
          }}
        >
          <SvgWidget
            svg={WidgetIcons.pencil}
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
            backgroundColor: '#2563EB',
            borderRadius: 3,
            overflow: 'hidden',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: 2,
          }}
        >
          <SvgWidget
            svg={WidgetIcons.microphone}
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
