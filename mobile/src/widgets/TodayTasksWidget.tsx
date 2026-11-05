import React from 'react';
import { FlexWidget, TextWidget, SvgWidget } from 'react-native-android-widget';
import { WidgetIcons } from './widgetIcons';
import { WidgetThemeMode, getWidgetThemePalette } from './widgetThemes';

export interface TaskItem {
  id: number;
  title: string;
  is_completed: boolean;
  timeframe?: string;
}

export interface UnallocatedItem {
  id: number | string;
  title: string;
  isInbox?: boolean;
  timeframe?: string;
  is_completed?: boolean;
}

export interface ShoppingItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  is_bought: boolean;
  from_pantry?: boolean;
}

export interface CombinedWidgetProps {
  activeTab?: string; // 'all' | 'today' | 'unallocated' | 'shopping'
  tasks?: TaskItem[];
  unallocated?: UnallocatedItem[];
  shoppingItems?: ShoppingItem[];
  items?: ShoppingItem[]; // Совместимость
  variant?: 'compact' | 'medium' | 'large';
  theme?: WidgetThemeMode;
}

/**
 * Форматирует строку для компактного отображения в виджете:
 * 1. Берет только первую строчку (до перевода строки \n).
 * 2. Если длина превышает maxChars, обрезает и добавляет '...'.
 */
function formatFirstLine(text: string | undefined | null, maxChars = 34): string {
  if (!text) return '';
  const firstLine = text.split(/\r?\n/)[0].trim();
  if (firstLine.length > maxChars) {
    return firstLine.slice(0, maxChars).trim() + '...';
  }
  return firstLine;
}

/**
 * Универсальный виджет задач, покупок и входящих для Android
 * Поддерживает 3 размера:
 * - compact (2x3 ячейки): базовый размер
 * - medium (3x4 ячейки): +1x+1 (больше строк, шире текст)
 * - large (4x5 ячеек): +2x+2 (максимальный дашборд)
 * И 2 темы:
 * - dark (тёмная)
 * - light (светлая)
 */
export function TodayTasksWidget({
  activeTab = 'all',
  tasks = [],
  unallocated = [],
  shoppingItems = [],
  items = [],
  variant = 'compact',
  theme = 'dark',
}: CombinedWidgetProps) {
  const palette = getWidgetThemePalette(theme);
  const actualShopping = shoppingItems.length > 0 ? shoppingItems : items;

  // 1. Дедупликация задач по ID и названию
  const seenTaskTitles = new Set<string>();
  const seenTaskIds = new Set<number>();
  const uniqueTasks = tasks.filter((t) => {
    if (!t || !t.title) return false;
    if (seenTaskIds.has(t.id)) return false;
    seenTaskIds.add(t.id);
    const clean = t.title.trim().toLowerCase();
    if (seenTaskTitles.has(clean)) return false;
    seenTaskTitles.add(clean);
    return true;
  });

  // 2. Дедупликация нераспределенных
  const seenUnallocTitles = new Set<string>();
  const uniqueUnallocated = unallocated.filter((u) => {
    if (!u || !u.title) return false;
    const clean = u.title.trim().toLowerCase();
    if (seenUnallocTitles.has(clean)) return false;
    seenUnallocTitles.add(clean);
    return true;
  });

  // 3. Дедупликация списка покупок
  const seenShopNames = new Set<string>();
  const uniqueShopping = actualShopping.filter((s) => {
    if (!s || !s.name || s.is_bought) return false;
    const clean = s.name.trim().toLowerCase();
    if (seenShopNames.has(clean)) return false;
    seenShopNames.add(clean);
    return true;
  });

  // Сортировка задач: сначала невыполненные
  const sortedTasks = [...uniqueTasks].sort(
    (a, b) => (a.is_completed ? 1 : 0) - (b.is_completed ? 1 : 0)
  );
  const uncompletedTasksCount = uniqueTasks.filter((t) => !t.is_completed).length;

  // Адаптивные лимиты и размеры под размер виджета
  const isLarge = variant === 'large';
  const isMedium = variant === 'medium';

  // Лимиты элементов в сводном режиме (all)
  const allTasksLimit = isLarge ? 10 : (isMedium ? 7 : 4);
  const allUnallocLimit = isLarge ? 7 : (isMedium ? 5 : 3);
  const allShopLimit = isLarge ? 7 : (isMedium ? 5 : 3);

  // Лимиты элементов в моно-вкладках
  const monoLimit = isLarge ? 20 : (isMedium ? 14 : 9);

  // Лимиты символов
  const taskTitleChars = isLarge ? 58 : (isMedium ? 46 : 34);
  const unallocTitleChars = isLarge ? 54 : (isMedium ? 44 : 32);
  const shopTitleChars = isLarge ? 58 : (isMedium ? 46 : 34);

  // Размеры иконок и шрифтов
  const iconSize = isLarge ? 13 : (isMedium ? 12 : 11);
  const sectionIconSize = isLarge ? 14 : (isMedium ? 13 : 12);
  const textSize = isLarge ? 10.5 : (isMedium ? 10 : 9);
  const headerTitleSize = isLarge ? 12 : (isMedium ? 11 : 10);
  const sectionTitleSize = isLarge ? 10.5 : (isMedium ? 10 : 9);
  const itemPaddingV = isLarge ? 3 : (isMedium ? 2.5 : 1.5);

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        paddingHorizontal: isLarge ? 8 : 6,
        paddingVertical: isLarge ? 8 : 6,
      }}
    >
      <FlexWidget
        style={{
          height: 'match_parent',
          width: 'match_parent',
          backgroundColor: palette.cardBg,
          borderRadius: 4,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: palette.border,
          padding: isLarge ? 8 : (isMedium ? 6 : 5),
          flexDirection: 'column',
        }}
      >
        {/* Верхняя панель: быстрые переключатели вкладок (слева) и логотип (справа) */}
        <FlexWidget
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: isLarge ? 6 : 4,
            marginBottom: isLarge ? 6 : 4,
            borderBottomWidth: 1,
            borderBottomColor: palette.divider,
          }}
        >
          {/* Быстрые фильтры-счетчики с векторными иконками (слева) */}
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Сегодня */}
            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'today' }}
              style={{
                backgroundColor: activeTab === 'today' ? palette.tabActiveTasksBg : palette.tabBg,
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: isLarge ? 6 : 4,
                paddingVertical: 2,
                marginRight: 3,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <SvgWidget
                svg={WidgetIcons.calendar}
                style={{ width: iconSize, height: iconSize, marginRight: 3 }}
              />
              <TextWidget
                text={`${uncompletedTasksCount}`}
                style={{
                  fontSize: textSize,
                  color: activeTab === 'today' ? palette.tabActiveTasksText : palette.tabInactiveText,
                  fontWeight: 'bold',
                }}
              />
            </FlexWidget>

            {/* Буфер */}
            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'unallocated' }}
              style={{
                backgroundColor: activeTab === 'unallocated' ? palette.tabActiveUnallocBg : palette.tabBg,
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: isLarge ? 6 : 4,
                paddingVertical: 2,
                marginRight: 3,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <SvgWidget
                svg={WidgetIcons.inbox}
                style={{ width: iconSize, height: iconSize, marginRight: 3 }}
              />
              <TextWidget
                text={`${uniqueUnallocated.length}`}
                style={{
                  fontSize: textSize,
                  color: activeTab === 'unallocated' ? palette.tabActiveUnallocText : palette.tabInactiveText,
                  fontWeight: 'bold',
                }}
              />
            </FlexWidget>

            {/* Покупки */}
            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'shopping' }}
              style={{
                backgroundColor: activeTab === 'shopping' ? palette.tabActiveShoppingBg : palette.tabBg,
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: isLarge ? 6 : 4,
                paddingVertical: 2,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <SvgWidget
                svg={WidgetIcons.cart}
                style={{ width: iconSize, height: iconSize, marginRight: 3 }}
              />
              <TextWidget
                text={`${uniqueShopping.length}`}
                style={{
                  fontSize: textSize,
                  color: activeTab === 'shopping' ? palette.tabActiveShoppingText : palette.tabInactiveText,
                  fontWeight: 'bold',
                }}
              />
            </FlexWidget>
          </FlexWidget>

          {/* Название приложения или кнопка возврата "Все" (справа) */}
          {activeTab === 'all' ? (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://tasks' }}
              style={{ flexDirection: 'row', alignItems: 'center' }}
            >
              <TextWidget
                text={isLarge ? 'Duda Tasks' : 'Duda'}
                style={{ fontSize: headerTitleSize, fontWeight: 'bold', color: palette.headerTitle }}
              />
            </FlexWidget>
          ) : (
            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'all' }}
              style={{
                backgroundColor: palette.backBtnBg,
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: 6,
                paddingVertical: 2.5,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <SvgWidget
                svg={WidgetIcons.backArrow}
                style={{ width: iconSize, height: iconSize, marginRight: 3 }}
              />
              <TextWidget
                text="Все"
                style={{ fontSize: textSize, fontWeight: 'bold', color: palette.backBtnText }}
              />
            </FlexWidget>
          )}
        </FlexWidget>

        {/* 2. Контентная область */}

        {/* РЕЖИМ 1: "ВСЕ" — Сводный виджет по 3 секциям */}
        {activeTab === 'all' && (
          <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
            {/* Секция: Сегодня */}
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://tasks' }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginBottom: 2,
              }}
            >
              <SvgWidget
                svg={WidgetIcons.calendar}
                style={{ width: sectionIconSize, height: sectionIconSize, marginRight: 4 }}
              />
              <TextWidget
                text={`СЕГОДНЯ (${uncompletedTasksCount})`}
                style={{ fontSize: sectionTitleSize, fontWeight: 'bold', color: palette.todaySectionTitle }}
              />
            </FlexWidget>

            {sortedTasks.slice(0, allTasksLimit).map((t) => (
              <FlexWidget
                key={`task-${t.id}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: palette.rowBg,
                  borderRadius: 3,
                  overflow: 'hidden',
                  paddingHorizontal: 4,
                  paddingVertical: itemPaddingV,
                  marginBottom: 2,
                }}
              >
                <FlexWidget
                  clickAction="TOGGLE_TASK"
                  clickActionData={{ taskId: t.id }}
                  style={{ marginRight: 4 }}
                >
                  <SvgWidget
                    svg={t.is_completed ? WidgetIcons.taskChecked : palette.taskUncheckedSvg}
                    style={{ width: iconSize + 1, height: iconSize + 1 }}
                  />
                </FlexWidget>
                <FlexWidget
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: 'duda://tasks' }}
                  style={{ flex: 1 }}
                >
                  <TextWidget
                    text={formatFirstLine(t.title, taskTitleChars)}
                    maxLines={1}
                    truncate="END"
                    style={{
                      fontSize: textSize,
                      color: t.is_completed ? palette.textCompleted : palette.textItem,
                    }}
                  />
                </FlexWidget>
              </FlexWidget>
            ))}
            {sortedTasks.length === 0 && (
              <FlexWidget
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'duda://tasks' }}
                style={{ marginBottom: 2 }}
              >
                <TextWidget
                  text="• Дел на сегодня нет"
                  style={{ fontSize: textSize - 0.5, color: palette.emptyText }}
                />
              </FlexWidget>
            )}

            {/* Секция: Буфер */}
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://inbox' }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginTop: isLarge ? 5 : 3,
                marginBottom: 2,
              }}
            >
              <SvgWidget
                svg={WidgetIcons.inbox}
                style={{ width: sectionIconSize, height: sectionIconSize, marginRight: 4 }}
              />
              <TextWidget
                text={`БУФЕР (${uniqueUnallocated.length})`}
                style={{ fontSize: sectionTitleSize, fontWeight: 'bold', color: palette.unallocSectionTitle }}
              />
            </FlexWidget>

            {uniqueUnallocated.slice(0, allUnallocLimit).map((u) => (
              <FlexWidget
                key={`unallocated-${u.id}`}
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'duda://inbox' }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: palette.rowBg,
                  borderRadius: 3,
                  overflow: 'hidden',
                  paddingHorizontal: 4,
                  paddingVertical: itemPaddingV,
                  marginBottom: 2,
                }}
              >
                <SvgWidget
                  svg={WidgetIcons.inbox}
                  style={{ width: iconSize, height: iconSize, marginRight: 4 }}
                />
                <FlexWidget style={{ flex: 1 }}>
                  <TextWidget
                    text={formatFirstLine(u.title, unallocTitleChars)}
                    maxLines={1}
                    truncate="END"
                    style={{
                      fontSize: textSize,
                      color: palette.textUnalloc,
                    }}
                  />
                </FlexWidget>
              </FlexWidget>
            ))}
            {uniqueUnallocated.length === 0 && (
              <TextWidget
                text="• Буфер пуст"
                style={{ fontSize: textSize - 0.5, color: palette.emptyText, marginBottom: 2 }}
              />
            )}

            {/* Секция: Покупки */}
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://shopping' }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginTop: isLarge ? 5 : 3,
                marginBottom: 2,
              }}
            >
              <SvgWidget
                svg={WidgetIcons.cart}
                style={{ width: sectionIconSize, height: sectionIconSize, marginRight: 4 }}
              />
              <TextWidget
                text={`ПОКУПКИ (${uniqueShopping.length})`}
                style={{ fontSize: sectionTitleSize, fontWeight: 'bold', color: palette.shoppingSectionTitle }}
              />
            </FlexWidget>

            {uniqueShopping.slice(0, allShopLimit).map((item) => (
              <FlexWidget
                key={`shop-${item.id}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: palette.rowBg,
                  borderRadius: 3,
                  overflow: 'hidden',
                  paddingHorizontal: 4,
                  paddingVertical: itemPaddingV,
                  marginBottom: 2,
                }}
              >
                <FlexWidget
                  clickAction="TOGGLE_SHOPPING"
                  clickActionData={{ itemId: item.id }}
                  style={{ marginRight: 4 }}
                >
                  <SvgWidget
                    svg={item.is_bought ? WidgetIcons.shoppingChecked : WidgetIcons.shoppingUnchecked}
                    style={{ width: iconSize + 1, height: iconSize + 1 }}
                  />
                </FlexWidget>
                <FlexWidget
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: 'duda://shopping' }}
                  style={{ flex: 1 }}
                >
                  <TextWidget
                    text={formatFirstLine(
                      `${item.name || ''}${
                        item.quantity ? ` (${item.quantity}${item.unit ? ' ' + item.unit : ''})` : ''
                      }`,
                      shopTitleChars
                    )}
                    maxLines={1}
                    truncate="END"
                    style={{
                      fontSize: textSize,
                      color: palette.textItem,
                    }}
                  />
                </FlexWidget>
              </FlexWidget>
            ))}
            {uniqueShopping.length === 0 && (
              <TextWidget
                text="• Список покупок пуст"
                style={{ fontSize: textSize - 0.5, color: palette.emptyText }}
              />
            )}
          </FlexWidget>
        )}

        {/* РЕЖИМ 2: "СЕГОДНЯ" (все дела на сегодня полным списком) */}
        {activeTab === 'today' && (
          <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://tasks' }}
              style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}
            >
              <SvgWidget
                svg={WidgetIcons.calendar}
                style={{ width: sectionIconSize, height: sectionIconSize, marginRight: 4 }}
              />
              <TextWidget
                text={`Все задачи на сегодня (${uncompletedTasksCount})`}
                style={{ fontSize: headerTitleSize, fontWeight: 'bold', color: palette.todaySectionTitle }}
              />
            </FlexWidget>

            {sortedTasks.length === 0 ? (
              <FlexWidget
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'duda://tasks' }}
                style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
              >
                <TextWidget
                  text="🎉 Все дела на сегодня выполнены!"
                  style={{ fontSize: textSize, color: palette.emptyText }}
                />
              </FlexWidget>
            ) : (
              sortedTasks.slice(0, monoLimit).map((t) => (
                <FlexWidget
                  key={`today-full-${t.id}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: palette.rowBg,
                    borderRadius: 3,
                    overflow: 'hidden',
                    paddingHorizontal: 4,
                    paddingVertical: itemPaddingV,
                    marginBottom: 2,
                  }}
                >
                  <FlexWidget
                    clickAction="TOGGLE_TASK"
                    clickActionData={{ taskId: t.id }}
                    style={{ marginRight: 4 }}
                  >
                    <SvgWidget
                      svg={t.is_completed ? WidgetIcons.taskChecked : palette.taskUncheckedSvg}
                      style={{ width: iconSize + 1, height: iconSize + 1 }}
                    />
                  </FlexWidget>
                  <FlexWidget
                    clickAction="OPEN_URI"
                    clickActionData={{ uri: 'duda://tasks' }}
                    style={{ flex: 1 }}
                  >
                    <TextWidget
                      text={formatFirstLine(t.title, taskTitleChars)}
                      maxLines={1}
                      truncate="END"
                      style={{
                        fontSize: textSize,
                        color: t.is_completed ? palette.textCompleted : palette.textItem,
                      }}
                    />
                  </FlexWidget>
                </FlexWidget>
              ))
            )}
          </FlexWidget>
        )}

        {/* РЕЖИМ 3: "БУФЕР" */}
        {activeTab === 'unallocated' && (
          <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://inbox' }}
              style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}
            >
              <SvgWidget
                svg={WidgetIcons.inbox}
                style={{ width: sectionIconSize, height: sectionIconSize, marginRight: 4 }}
              />
              <TextWidget
                text={`Буфер (${uniqueUnallocated.length})`}
                style={{ fontSize: headerTitleSize, fontWeight: 'bold', color: palette.unallocSectionTitle }}
              />
            </FlexWidget>

            {uniqueUnallocated.length === 0 ? (
              <FlexWidget
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'duda://inbox' }}
                style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
              >
                <TextWidget
                  text="✨ Буфер пуст!"
                  style={{ fontSize: textSize, color: palette.emptyText }}
                />
              </FlexWidget>
            ) : (
              uniqueUnallocated.slice(0, monoLimit).map((u) => (
                <FlexWidget
                  key={`unalloc-full-${u.id}`}
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: 'duda://inbox' }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: palette.rowBg,
                    borderRadius: 3,
                    overflow: 'hidden',
                    paddingHorizontal: 4,
                    paddingVertical: itemPaddingV,
                    marginBottom: 2,
                  }}
                >
                  <SvgWidget
                    svg={WidgetIcons.inbox}
                    style={{ width: iconSize, height: iconSize, marginRight: 4 }}
                  />
                  <FlexWidget style={{ flex: 1 }}>
                    <TextWidget
                      text={formatFirstLine(u.title, unallocTitleChars)}
                      maxLines={1}
                      truncate="END"
                      style={{
                        fontSize: textSize,
                        color: palette.textUnalloc,
                      }}
                    />
                  </FlexWidget>
                </FlexWidget>
              ))
            )}
          </FlexWidget>
        )}

        {/* РЕЖИМ 4: "ПОКУПКИ" */}
        {activeTab === 'shopping' && (
          <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://shopping' }}
              style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}
            >
              <SvgWidget
                svg={WidgetIcons.cart}
                style={{ width: sectionIconSize, height: sectionIconSize, marginRight: 4 }}
              />
              <TextWidget
                text={`Список покупок (${uniqueShopping.length})`}
                style={{ fontSize: headerTitleSize, fontWeight: 'bold', color: palette.shoppingSectionTitle }}
              />
            </FlexWidget>

            {uniqueShopping.length === 0 ? (
              <FlexWidget
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'duda://shopping' }}
                style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
              >
                <TextWidget
                  text="✨ Список покупок пуст!"
                  style={{ fontSize: textSize, color: palette.emptyText }}
                />
              </FlexWidget>
            ) : (
              uniqueShopping.slice(0, monoLimit).map((item) => (
                <FlexWidget
                  key={`shop-full-${item.id}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: palette.rowBg,
                    borderRadius: 3,
                    overflow: 'hidden',
                    paddingHorizontal: 4,
                    paddingVertical: itemPaddingV,
                    marginBottom: 2,
                  }}
                >
                  <FlexWidget
                    clickAction="TOGGLE_SHOPPING"
                    clickActionData={{ itemId: item.id }}
                    style={{ marginRight: 4 }}
                  >
                    <SvgWidget
                      svg={item.is_bought ? WidgetIcons.shoppingChecked : WidgetIcons.shoppingUnchecked}
                      style={{ width: iconSize + 1, height: iconSize + 1 }}
                    />
                  </FlexWidget>
                  <FlexWidget
                    clickAction="OPEN_URI"
                    clickActionData={{ uri: 'duda://shopping' }}
                    style={{ flex: 1 }}
                  >
                    <TextWidget
                      text={formatFirstLine(
                        `${item.name || ''}${
                          item.quantity ? ` (${item.quantity}${item.unit ? ' ' + item.unit : ''})` : ''
                        }`,
                        shopTitleChars
                      )}
                      maxLines={1}
                      truncate="END"
                      style={{ fontSize: textSize, color: palette.textItem }}
                    />
                  </FlexWidget>
                </FlexWidget>
              ))
            )}
          </FlexWidget>
        )}
      </FlexWidget>
    </FlexWidget>
  );
}

// Экспорт для совместимости
export { TodayTasksWidget as UnifiedTasksAndShoppingWidget };
