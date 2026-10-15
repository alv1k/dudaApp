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
    // Вычёркивание/отметка задачи
    if (clickAction === 'TOGGLE_TASK' || clickAction.startsWith('TOGGLE_TASK_')) {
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

    case 'TodayTasksWidget': {
      let tasks: any[] = [];
      try {
        tasks = await TasksAPI.getAll('today');
      } catch {
        tasks = await LocalStorage.getTasks('today');
      }
      renderWidget(<TodayTasksWidget tasks={tasks} />);
      break;
    }

    case 'ShoppingListWidget': {
      let items: any[] = [];
      try {
        items = await ShoppingAPI.getAll(false);
      } catch {
        items = await LocalStorage.getShopping(false);
      }
      renderWidget(<ShoppingListWidget items={items} />);
      break;
    }

    default:
      break;
  }
}
