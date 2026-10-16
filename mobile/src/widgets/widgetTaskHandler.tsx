import React from 'react';
import { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { QuickCaptureWidget } from './QuickCaptureWidget';
import { TodayTasksWidget } from './TodayTasksWidget';
import { ShoppingListWidget } from './ShoppingListWidget';
import { TasksAPI, ShoppingAPI, InboxAPI } from '../api/client';
import { LocalStorage } from '../api/storage';

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, clickAction, renderWidget } = props;

  // 1. Обработка кликов по элементам виджетов
  if (widgetAction === 'WIDGET_CLICK' && clickAction) {
    // Переключение вкладок (Все / Сегодня / Нераспределенные / Покупки)
    if (clickAction === 'SELECT_TAB') {
      const tab = props.clickActionData?.tab as string;
      if (tab) {
        await LocalStorage.setWidgetTab(tab, widgetInfo.widgetName);
      }
    }
    // Вычёркивание/отметка задачи
    else if (clickAction === 'TOGGLE_TASK' || clickAction.startsWith('TOGGLE_TASK_')) {
      const taskId =
        (props.clickActionData?.taskId as number) ??
        (clickAction.startsWith('TOGGLE_TASK_')
          ? parseInt(clickAction.replace('TOGGLE_TASK_', ''), 10)
          : null);

      if (taskId) {
        try {
          await TasksAPI.toggle(taskId);
        } catch (err) {
          console.warn('Failed to toggle task from widget:', err);
        }
      }
    }
    // Вычёркивание купленного товара
    else if (clickAction === 'TOGGLE_SHOPPING' || clickAction.startsWith('TOGGLE_SHOPPING_')) {
      const itemId =
        (props.clickActionData?.itemId as number) ??
        (clickAction.startsWith('TOGGLE_SHOPPING_')
          ? parseInt(clickAction.replace('TOGGLE_SHOPPING_', ''), 10)
          : null);

      if (itemId) {
        try {
          await ShoppingAPI.toggle(itemId);
        } catch (err) {
          console.warn('Failed to toggle shopping item from widget:', err);
        }
      }
    }
  }

  // 2. Отрисовка актуального состояния виджетов (работает и онлайн, и оффлайн)
  switch (widgetInfo.widgetName) {
    case 'QuickCaptureWidget': {
      let pendingCount = 0;
      try {
        const inboxItems = await InboxAPI.getAll(true);
        pendingCount = inboxItems.length;
      } catch {
        const local = await LocalStorage.getInbox(true);
        pendingCount = local.length;
      }
      renderWidget(<QuickCaptureWidget pendingCount={pendingCount} />);
      break;
    }

    case 'TodayTasksWidget':
    case 'ShoppingListWidget': {
      let tasks: any[] = [];
      let unallocated: any[] = [];
      let shopping: any[] = [];

      // Загрузка дел на сегодня
      try {
        tasks = await TasksAPI.getAll('today');
      } catch {
        tasks = await LocalStorage.getTasks('today');
      }

      // Загрузка нераспределенных дел (буфер входящих + дела "скоро")
      try {
        const inbox = await InboxAPI.getAll(true);
        const soon = await TasksAPI.getAll('soon');
        unallocated = [
          ...inbox.map((i: any) => ({ id: i.id, title: i.raw_text, isInbox: true })),
          ...soon.map((t: any) => ({
            id: t.id,
            title: t.title,
            isInbox: false,
            is_completed: t.is_completed,
          })),
        ];
      } catch {
        const inbox = await LocalStorage.getInbox(true);
        const allLocal = await LocalStorage.getTasks();
        const soon = allLocal.filter((t: any) => t.timeframe === 'soon');
        unallocated = [
          ...inbox.map((i: any) => ({ id: i.id, title: i.raw_text, isInbox: true })),
          ...soon.map((t: any) => ({
            id: t.id,
            title: t.title,
            isInbox: false,
            is_completed: t.is_completed,
          })),
        ];
      }

      // Загрузка списка покупок
      try {
        shopping = await ShoppingAPI.getAll(false);
      } catch {
        shopping = await LocalStorage.getShopping(false);
      }

      const defaultTab = widgetInfo.widgetName === 'ShoppingListWidget' ? 'shopping' : 'today';
      const storedTab = await LocalStorage.getWidgetTab(widgetInfo.widgetName);
      const activeTab = storedTab || defaultTab;

      renderWidget(
        <TodayTasksWidget
          activeTab={activeTab}
          tasks={tasks}
          unallocated={unallocated}
          shoppingItems={shopping}
        />
      );
      break;
    }

    default:
      break;
  }
}
