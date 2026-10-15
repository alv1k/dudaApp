import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface QuickCaptureWidgetProps {
  pendingCount?: number;
}

/**
 * Виджет рабочего стола Android: "Быстрый ввод" (2x1)
 * Компактный виджет с двумя кнопками: Карандаш (текст) и Микрофон (голос)
 */
export function QuickCaptureWidget(_props: QuickCaptureWidgetProps = {}) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0F172A',
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
        paddingVertical: 6,
      }}
    >
      {/* Кнопка карандаша (Текстовая заметка) */}
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'lifepantry://quick-text' }}
        style={{
          flex: 1,
          height: 'match_parent',
          backgroundColor: '#1E293B',
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 4,
        }}
      >
        <TextWidget
          text="✏️"
          style={{
            fontSize: 22,
          }}
        />
      </FlexWidget>

      {/* Кнопка микрофона (Мгновенная голосовая запись) */}
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'lifepantry://quick-voice' }}
        style={{
          flex: 1,
          height: 'match_parent',
          backgroundColor: '#3B82F6',
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: 4,
        }}
      >
        <TextWidget
          text="🎙️"
          style={{
            fontSize: 22,
          }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}
