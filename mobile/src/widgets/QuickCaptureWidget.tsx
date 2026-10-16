import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface QuickCaptureWidgetProps {
  pendingCount?: number;
}

/**
 * Виджет рабочего стола Android: "Быстрый ввод" (занимает 2 ячейки)
 * Содержит 2 интерактивные ячейки-кнопки:
 * - 1-я ячейка: Текстовая запись (✏️ Заметка)
 * - 2-я ячейка: Мгновенная голосовая запись (🎙️ Голос) со счетчиком неразобранного буфера
 */
export function QuickCaptureWidget({ pendingCount = 0 }: QuickCaptureWidgetProps = {}) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0B0F19',
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 5,
      }}
    >
      {/* 1-я ячейка: Текстовая заметка */}
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'lifepantry://quick-text' }}
        style={{
          flex: 1,
          height: 'match_parent',
          backgroundColor: '#1E293B',
          borderRadius: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 3,
          paddingHorizontal: 6,
        }}
      >
        <TextWidget
          text="✏️"
          style={{
            fontSize: 18,
            marginRight: 6,
          }}
        />
        <TextWidget
          text="Заметка"
          style={{
            fontSize: 13,
            fontWeight: 'bold',
            color: '#E2E8F0',
          }}
        />
      </FlexWidget>

      {/* 2-я ячейка: Голосовая запись */}
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'lifepantry://quick-voice' }}
        style={{
          flex: 1,
          height: 'match_parent',
          backgroundColor: '#2563EB',
          borderRadius: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: 3,
          paddingHorizontal: 6,
        }}
      >
        <TextWidget
          text="🎙️"
          style={{
            fontSize: 18,
            marginRight: 6,
          }}
        />
        <TextWidget
          text="Голос"
          style={{
            fontSize: 13,
            fontWeight: 'bold',
            color: '#FFFFFF',
          }}
        />
        {pendingCount > 0 && (
          <FlexWidget
            style={{
              backgroundColor: '#EF4444',
              borderRadius: 8,
              paddingHorizontal: 5,
              paddingVertical: 1,
              marginLeft: 6,
            }}
          >
            <TextWidget
              text={pendingCount.toString()}
              style={{
                fontSize: 10,
                fontWeight: 'bold',
                color: '#FFFFFF',
              }}
            />
          </FlexWidget>
        )}
      </FlexWidget>
    </FlexWidget>
  );
}
