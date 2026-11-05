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
    const unallocated = inboxItems.map((i: any) => ({
      id: i.id,
      title: i.raw_text,
      isInbox: true,
    }));
    const shoppingItems = await LocalStorage.getShopping(false);
    const widgetTheme = await LocalStorage.getWidgetTheme();

    // 1. Дела на сегодня: компактный (2x3), средний (3x4) и большой (4x5)
    const activeTabCompact = await LocalStorage.getWidgetTab('TodayTasksWidget');
    try {
      await requestWidgetUpdate({
        widgetName: 'TodayTasksWidget',
        renderWidget: () => (
          <TodayTasksWidget
            variant="compact"
            theme={widgetTheme}
            activeTab={activeTabCompact || 'all'}
            tasks={todayTasks}
            unallocated={unallocated}
            shoppingItems={shoppingItems}
          />
        ),
      });
    } catch (e) {
      console.warn('TodayTasksWidget update error:', e);
    }

    const activeTabMedium = await LocalStorage.getWidgetTab('TodayTasksWidgetMedium');
    try {
      await requestWidgetUpdate({
        widgetName: 'TodayTasksWidgetMedium',
        renderWidget: () => (
          <TodayTasksWidget
            variant="medium"
            theme={widgetTheme}
            activeTab={activeTabMedium || 'all'}
            tasks={todayTasks}
            unallocated={unallocated}
            shoppingItems={shoppingItems}
          />
        ),
      });
    } catch (e) {
      console.warn('TodayTasksWidgetMedium update error:', e);
    }

    const activeTabLarge = await LocalStorage.getWidgetTab('TodayTasksWidgetLarge');
    try {
      await requestWidgetUpdate({
        widgetName: 'TodayTasksWidgetLarge',
        renderWidget: () => (
          <TodayTasksWidget
            variant="large"
            theme={widgetTheme}
            activeTab={activeTabLarge || 'all'}
            tasks={todayTasks}
            unallocated={unallocated}
            shoppingItems={shoppingItems}
          />
        ),
      });
    } catch (e) {
      console.warn('TodayTasksWidgetLarge update error:', e);
    }

    // 3. Быстрый ввод (2 ячейки)
    try {
      await requestWidgetUpdate({
        widgetName: 'QuickCaptureWidget',
        renderWidget: () => <QuickCaptureWidget theme={widgetTheme} />,
      });
      console.log('QuickCaptureWidget updated successfully!');
    } catch (e) {
      console.warn('QuickCaptureWidget update error:', e);
    }
  } catch (err) {
    console.warn('updateAppWidgets general error:', err);
  }
}
