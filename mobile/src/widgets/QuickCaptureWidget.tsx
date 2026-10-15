import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface QuickCaptureWidgetProps {
  pendingCount: number;
}

/**
 * Виджет рабочего стола Android: "Быстрый ввод" (4x1)
 * Размещается на домашнем экране.
 * Содержит кнопки быстрого открытия ввода и индикатор буфера неразобранного.
 */
export function QuickCaptureWidget({ pendingCount = 0 }: QuickCaptureWidgetProps) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#1E293B',
        borderRadius: 20,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
      }}
    >
      {/* Кнопка текстовой заметки */}
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: '#334155',
          borderRadius: 14,
          paddingHorizontal: 14,
          paddingVertical: 10,
          flex: 1,
          marginRight: 10,
        }}
      >
        <TextWidget
          text="✏️ Записать мысль..."
          style={{
            fontSize: 14,
            color: '#94A3B8',
          }}
        />
      </FlexWidget>

      {/* Кнопка записи голоса (Аудио / Микрофон) */}
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: '#3B82F6',
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 10,
        }}
      >
        <TextWidget
          text="🎙️"
          style={{
            fontSize: 20,
          }}
        />
      </FlexWidget>

      {/* Бейдж-счетчик буфера */}
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          height: 44,
          paddingHorizontal: 12,
          borderRadius: 14,
          backgroundColor: pendingCount > 0 ? '#F59E0B' : '#334155',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <TextWidget
          text={`📥 ${pendingCount}`}
          style={{
            fontSize: 14,
            color: '#FFFFFF',
            fontWeight: 'bold',
          }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}
