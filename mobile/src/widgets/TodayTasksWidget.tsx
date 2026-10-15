import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface TaskItem {
  id: number;
  title: string;
  is_completed: boolean;
}

interface TodayTasksWidgetProps {
  tasks: TaskItem[];
}

/**
 * Виджет рабочего стола Android: "Дела на сегодня" (4x2 / 4x3)
 * Позволяет отмечать выполнение дел прямо с экрана блокировки или домашнего экрана
 */
export function TodayTasksWidget({ tasks = [] }: TodayTasksWidgetProps) {
  const displayTasks = tasks.slice(0, 4);

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0F172A',
        borderRadius: 20,
        padding: 16,
        flexDirection: 'column',
      }}
    >
      {/* Заголовок виджета */}
      <FlexWidget
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <FlexWidget clickAction="OPEN_APP" style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget
            text="📅 Дела на сегодня"
            style={{
              fontSize: 16,
              fontWeight: 'bold',
              color: '#F8FAFC',
            }}
          />
        </FlexWidget>

        <FlexWidget
          clickAction="OPEN_APP"
          style={{
            backgroundColor: '#3B82F6',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <TextWidget
            text="+ Дело"
            style={{ fontSize: 12, color: '#FFFFFF', fontWeight: 'bold' }}
          />
        </FlexWidget>
      </FlexWidget>

      {/* Список задач */}
      {displayTasks.length === 0 ? (
        <FlexWidget
          clickAction="OPEN_APP"
          style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
        >
          <TextWidget
            text="🎉 Все дела на сегодня выполнены!"
            style={{ fontSize: 13, color: '#64748B' }}
          />
        </FlexWidget>
      ) : (
        displayTasks.map((t) => (
          <FlexWidget
            key={t.id}
            clickAction="TOGGLE_TASK"
            clickActionData={{ taskId: t.id }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#1E293B',
              borderRadius: 10,
              padding: 10,
              marginBottom: 6,
            }}
          >
            <TextWidget
              text={t.is_completed ? '✅' : '⬜'}
              style={{ fontSize: 16, marginRight: 8 }}
            />
            <TextWidget
              text={t.title}
              style={{
                fontSize: 13,
                color: t.is_completed ? '#64748B' : '#E2E8F0',
              }}
            />
          </FlexWidget>
        ))
      )}
    </FlexWidget>
  );
}
