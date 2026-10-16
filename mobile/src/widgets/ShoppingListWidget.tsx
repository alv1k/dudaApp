import React from 'react';
import { TodayTasksWidget, CombinedWidgetProps } from './TodayTasksWidget';

/**
 * Виджет рабочего стола Android: "Список покупок"
 * Теперь использует единый объединенный виджет (Задачи + Покупки + Нераспределенные)
 * по умолчанию отображая вкладку Покупок (или Все).
 */
export function ShoppingListWidget(props: CombinedWidgetProps) {
  return <TodayTasksWidget activeTab={props.activeTab || 'shopping'} {...props} />;
}
