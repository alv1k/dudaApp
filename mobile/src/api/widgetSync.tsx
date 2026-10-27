import React from 'react';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { TodayTasksWidget } from '../widgets/TodayTasksWidget';
import { QuickCaptureWidget } from '../widgets/QuickCaptureWidget';
import { LocalStorage } from './storage';

/**
 * Синхронизирует и перерисовывает все виджеты на домашнем экране Android
 * Вызывается после любых изменений в задачах, покупках или входящих.
 */
export async function updateAppWidgets() {
  try {
    const todayTasks = await LocalStorage.getTasks('today');
    const inboxItems = await LocalStorage.getInbox(true);
    const allTasks = await LocalStorage.getTasks();
    const extraTasks = allTasks.filter((t: any) => t.timeframe === 'soon' || t.timeframe === 'household');
    const unallocated = [
      ...inboxItems.map((i: any) => ({ id: i.id, title: i.raw_text, isInbox: true })),
      ...extraTasks.map((t: any) => ({
        id: t.id,
        title: t.title,
        isInbox: false,
        timeframe: t.timeframe,
        is_completed: t.is_completed,
      })),
    ];
    const shoppingItems = await LocalStorage.getShopping(false);

    // 1. Дела на сегодня / Объединенный виджет (Задачи + Покупки + Буфер)
    const activeTabToday = await LocalStorage.getWidgetTab('TodayTasksWidget');
    try {
      await requestWidgetUpdate({
        widgetName: 'TodayTasksWidget',
        renderWidget: () => (
          <TodayTasksWidget
            activeTab={activeTabToday || 'all'}
            tasks={todayTasks}
            unallocated={unallocated}
            shoppingItems={shoppingItems}
          />
        ),
      });
      console.log('TodayTasksWidget updated successfully!');
    } catch (e) {
      console.warn('TodayTasksWidget update error:', e);
    }

    // 3. Быстрый ввод (2 ячейки)
    try {
      await requestWidgetUpdate({
        widgetName: 'QuickCaptureWidget',
        renderWidget: () => <QuickCaptureWidget />,
      });
      console.log('QuickCaptureWidget updated successfully!');
    } catch (e) {
      console.warn('QuickCaptureWidget update error:', e);
    }
  } catch (err) {
    console.warn('updateAppWidgets general error:', err);
  }
}
