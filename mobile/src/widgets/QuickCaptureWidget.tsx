import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface QuickCaptureWidgetProps {
  pendingCount?: number;
}

/**
 * Виджет рабочего стола Android: "Быстрый ввод" (2 ячейки по горизонтали: 2x1)
 * Содержит 2 интерактивные кнопки только с иконками:
 * - 1-я ячейка: Текстовая запись (✏️)
 * - 2-я ячейка: Мгновенная голосовая запись (🎙️) с индикатором неразобранного буфера
 */
export function QuickCaptureWidget({ pendingCount = 0 }: QuickCaptureWidgetProps = {}) {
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
        {/* 1-я ячейка: Текстовая заметка (только иконка) */}
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'lifepantry://quick-text' }}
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
          <TextWidget
            text="✏️"
            style={{
              fontSize: 18,
            }}
          />
        </FlexWidget>

        {/* 2-я ячейка: Голосовая запись (только иконка + счетчик) */}
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'lifepantry://quick-voice' }}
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
          <TextWidget
            text="🎙️"
            style={{
              fontSize: 18,
            }}
          />
          {pendingCount > 0 && (
            <FlexWidget
              style={{
                backgroundColor: '#EF4444',
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: 4,
                paddingVertical: 1,
                marginLeft: 3,
              }}
            >
              <TextWidget
                text={pendingCount > 9 ? '9+' : pendingCount.toString()}
                style={{
                  fontSize: 12,
                  fontWeight: 'bold',
                  color: '#FFFFFF',
                }}
              />
            </FlexWidget>
          )}
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  );
}
