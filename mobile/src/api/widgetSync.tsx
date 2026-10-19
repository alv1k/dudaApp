import React from 'react';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { TodayTasksWidget } from '../widgets/TodayTasksWidget';
import { ShoppingListWidget } from '../widgets/ShoppingListWidget';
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
    const soonTasks = allTasks.filter((t: any) => t.timeframe === 'soon');
    const unallocated = [
      ...inboxItems.map((i: any) => ({ id: i.id, title: i.raw_text, isInbox: true })),
      ...soonTasks.map((t: any) => ({
        id: t.id,
        title: t.title,
        isInbox: false,
        is_completed: t.is_completed,
      })),
    ];
    const shoppingItems = await LocalStorage.getShopping(false);

    // 1. Дела на сегодня / Объединенный виджет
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
    } catch {
      // Игнорируем если виджет не вынесен на экран
    }

    // 2. Список покупок / Объединенный виджет
    const activeTabShopping = await LocalStorage.getWidgetTab('ShoppingListWidget');
    try {
      await requestWidgetUpdate({
        widgetName: 'ShoppingListWidget',
        renderWidget: () => (
          <ShoppingListWidget
            activeTab={activeTabShopping || 'shopping'}
            tasks={todayTasks}
            unallocated={unallocated}
            shoppingItems={shoppingItems}
          />
        ),
      });
    } catch {
      // Игнорируем если виджет не вынесен на экран
    }

    // 3. Быстрый ввод / счетчик буфера (2 ячейки)
    try {
      await requestWidgetUpdate({
        widgetName: 'QuickCaptureWidget',
        renderWidget: () => <QuickCaptureWidget pendingCount={inboxItems.length} />,
      });
      console.log('QuickCaptureWidget updated successfully!');
    } catch (e) {
      console.warn('QuickCaptureWidget update error:', e);
    }
  } catch (err) {
    console.warn('updateAppWidgets general error:', err);
  }
}
