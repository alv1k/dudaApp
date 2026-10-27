import React from 'react';
import { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { QuickCaptureWidget } from './QuickCaptureWidget';
import { TodayTasksWidget } from './TodayTasksWidget';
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

  // 2. Отрисовка актуального состояния виджетов (мгновенно из локального кэша)
  switch (widgetInfo.widgetName) {
    case 'QuickCaptureWidget': {
      const localInbox = await LocalStorage.getInbox(true);
      renderWidget(<QuickCaptureWidget pendingCount={localInbox.length} />);

      // В фоне (если есть сеть) проверяем обновления без блокировки отрисовки
      if (widgetAction !== 'WIDGET_CLICK') {
        try {
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject('timeout'), 3000));
          const inboxItems = (await Promise.race([InboxAPI.getAll(true), timeoutPromise])) as any[];
          if (Array.isArray(inboxItems) && inboxItems.length !== localInbox.length) {
            renderWidget(<QuickCaptureWidget pendingCount={inboxItems.length} />);
          }
        } catch { }
      }
      break;
    }

    case 'TodayTasksWidget': {
      // 1. Сразу считываем локальные данные и рендерим без задержек (0-5 мс)
      const tasks = await LocalStorage.getTasks('today');
      const inbox = await LocalStorage.getInbox(true);
      const allLocal = await LocalStorage.getTasks();
      const soon = allLocal.filter((t: any) => t.timeframe === 'soon');
      const unallocated = [
        ...inbox.map((i: any) => ({ id: i.id, title: i.raw_text, isInbox: true })),
        ...soon.map((t: any) => ({
          id: t.id,
          title: t.title,
          isInbox: false,
          is_completed: t.is_completed,
        })),
      ];
      const shopping = await LocalStorage.getShopping(false);
      const storedTab = await LocalStorage.getWidgetTab(widgetInfo.widgetName);
      const activeTab = storedTab || 'all';

      renderWidget(
        <TodayTasksWidget
          activeTab={activeTab}
          tasks={tasks}
          unallocated={unallocated}
          shoppingItems={shopping}
        />
      );

      // 2. Если это плановое фоновое обновление (не клик), пробуем короткий фоновый запрос к API
      if (widgetAction !== 'WIDGET_CLICK') {
        try {
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject('timeout'), 3500));
          const [remoteTasks, remoteInbox, remoteShopping] = (await Promise.race([
            Promise.all([
              TasksAPI.getAll('today'),
              InboxAPI.getAll(true),
              ShoppingAPI.getAll(false),
            ]),
            timeoutPromise,
          ])) as [any[], any[], any[]];

          if (Array.isArray(remoteTasks) && Array.isArray(remoteInbox) && Array.isArray(remoteShopping)) {
            const freshAll = await LocalStorage.getTasks();
            const freshSoon = freshAll.filter((t: any) => t.timeframe === 'soon');
            const freshUnalloc = [
              ...remoteInbox.map((i: any) => ({ id: i.id, title: i.raw_text, isInbox: true })),
              ...freshSoon.map((t: any) => ({
                id: t.id,
                title: t.title,
                isInbox: false,
                is_completed: t.is_completed,
              })),
            ];

            renderWidget(
              <TodayTasksWidget
                activeTab={activeTab}
                tasks={remoteTasks}
                unallocated={freshUnalloc}
                shoppingItems={remoteShopping}
              />
            );
          }
        } catch { }
      }
      break;
    }

    default:
      break;
  }
}
