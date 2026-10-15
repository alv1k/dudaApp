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
    // 1. Дела на сегодня
    const todayTasks = await LocalStorage.getTasks('today');
    try {
      await requestWidgetUpdate({
        widgetName: 'TodayTasksWidget',
        renderWidget: () => <TodayTasksWidget tasks={todayTasks} />,
      });
    } catch {
      // Игнорируем если виджет не вынесен на экран
    }

    // 2. Список покупок
    const shoppingItems = await LocalStorage.getShopping(false);
    try {
      await requestWidgetUpdate({
        widgetName: 'ShoppingListWidget',
        renderWidget: () => <ShoppingListWidget items={shoppingItems} />,
      });
    } catch {
      // Игнорируем если виджет не вынесен на экран
    }

    // 3. Быстрый ввод / счетчик буфера
    const inboxItems = await LocalStorage.getInbox(true);
    try {
      await requestWidgetUpdate({
        widgetName: 'QuickCaptureWidget',
        renderWidget: () => <QuickCaptureWidget pendingCount={inboxItems.length} />,
      });
    } catch {
      // Игнорируем если виджет не вынесен на экран
    }
  } catch (err) {
    console.warn('updateAppWidgets general error:', err);
  }
}
