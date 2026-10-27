import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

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
 * Единый компактный виджет рабочего стола Android:
 * Отображает:
 * 1. Дела на сегодня (мелкий чёткий шрифт, интерактивные чекбоксы)
 * 2. Буфер входящих
 * 3. Список покупок
 */
export function TodayTasksWidget({
  activeTab = 'all',
  tasks = [],
  unallocated = [],
  shoppingItems = [],
  items = [],
}: CombinedWidgetProps) {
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

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        paddingHorizontal: 6,
        paddingVertical: 6,
      }}
    >
      <FlexWidget
        style={{
          height: 'match_parent',
          width: 'match_parent',
          backgroundColor: '#0B0F19',
          borderRadius: 3,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: '#334155',
          padding: 5,
          flexDirection: 'column',
        }}
      >
        {/* Верхняя компактная панель: заголовок и счетчики-переключатели */}
        <FlexWidget
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 4,
            marginBottom: 4,
            borderBottomWidth: 1,
            borderBottomColor: '#1E293B',
          }}
        >
          {activeTab === 'all' ? (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://tasks' }}
              style={{ flexDirection: 'row', alignItems: 'center' }}
            >
              <TextWidget
                text="Duda"
                style={{ fontSize: 10, fontWeight: 'bold', color: '#F8FAFC' }}
              />
            </FlexWidget>
          ) : (
            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'all' }}
              style={{
                backgroundColor: '#2563EB',
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: 5,
                paddingVertical: 2,
              }}
            >
              <TextWidget
                text="← Все"
                style={{ fontSize: 9, fontWeight: 'bold', color: '#FFFFFF' }}
              />
            </FlexWidget>
          )}

          {/* Быстрые фильтры-счетчики */}
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'today' }}
              style={{
                backgroundColor: activeTab === 'today' ? '#1E3A8A' : '#1E293B',
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: 4,
                paddingVertical: 1.5,
                marginLeft: 2,
              }}
            >
              <TextWidget
                text={`📅 ${uncompletedTasksCount}`}
                style={{
                  fontSize: 8.5,
                  color: activeTab === 'today' ? '#60A5FA' : '#94A3B8',
                  fontWeight: 'bold',
                }}
              />
            </FlexWidget>

            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'unallocated' }}
              style={{
                backgroundColor: activeTab === 'unallocated' ? '#78350F' : '#1E293B',
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: 4,
                paddingVertical: 1.5,
                marginLeft: 3,
              }}
            >
              <TextWidget
                text={`📥 ${uniqueUnallocated.length}`}
                style={{
                  fontSize: 8.5,
                  color: activeTab === 'unallocated' ? '#FBBF24' : '#94A3B8',
                  fontWeight: 'bold',
                }}
              />
            </FlexWidget>

            <FlexWidget
              clickAction="SELECT_TAB"
              clickActionData={{ tab: 'shopping' }}
              style={{
                backgroundColor: activeTab === 'shopping' ? '#064E3B' : '#1E293B',
                borderRadius: 3,
                overflow: 'hidden',
                paddingHorizontal: 4,
                paddingVertical: 1.5,
                marginLeft: 3,
              }}
            >
              <TextWidget
                text={`🛒 ${uniqueShopping.length}`}
                style={{
                  fontSize: 8.5,
                  color: activeTab === 'shopping' ? '#34D399' : '#94A3B8',
                  fontWeight: 'bold',
                }}
              />
            </FlexWidget>
          </FlexWidget>
        </FlexWidget>

        {/* 2. Контентная область */}

        {/* РЕЖИМ 1: "ВСЕ" — Сводный виджет по 3 секциям: Сегодня, Нераспределенные, Покупки */}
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
              <TextWidget
                text={`📅 СЕГОДНЯ (${uncompletedTasksCount})`}
                style={{ fontSize: 9, fontWeight: 'bold', color: '#60A5FA' }}
              />
            </FlexWidget>

            {sortedTasks.slice(0, 4).map((t) => (
              <FlexWidget
                key={`task-${t.id}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#1E293B50',
                  borderRadius: 3,
                  overflow: 'hidden',
                  paddingHorizontal: 4,
                  paddingVertical: 1.5,
                  marginBottom: 2,
                }}
              >
                <FlexWidget
                  clickAction="TOGGLE_TASK"
                  clickActionData={{ taskId: t.id }}
                  style={{ marginRight: 4 }}
                >
                  <TextWidget
                    text={t.is_completed ? '✅' : '⬜'}
                    style={{ fontSize: 9 }}
                  />
                </FlexWidget>
                <FlexWidget
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: 'duda://tasks' }}
                  style={{ flex: 1 }}
                >
                  <TextWidget
                    text={formatFirstLine(t.title, 34)}
                    maxLines={1}
                    truncate="END"
                    style={{
                      fontSize: 9,
                      color: t.is_completed ? '#64748B' : '#F1F5F9',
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
                  style={{ fontSize: 8.5, color: '#64748B' }}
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
                marginTop: 3,
                marginBottom: 2,
              }}
            >
              <TextWidget
                text={`📥 БУФЕР (${uniqueUnallocated.length})`}
                style={{ fontSize: 9, fontWeight: 'bold', color: '#FBBF24' }}
              />
            </FlexWidget>

            {uniqueUnallocated.slice(0, 3).map((u) => (
              <FlexWidget
                key={`unallocated-${u.id}`}
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'duda://inbox' }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#1E293B50',
                  borderRadius: 3,
                  overflow: 'hidden',
                  paddingHorizontal: 4,
                  paddingVertical: 1.5,
                  marginBottom: 2,
                }}
              >
                <TextWidget
                  text={u.isInbox ? '📥 ' : (u.timeframe === 'household' ? '🏠 ' : '⏳ ')}
                  style={{ fontSize: 9, marginRight: 4 }}
                />
                <FlexWidget style={{ flex: 1 }}>
                  <TextWidget
                    text={formatFirstLine(u.title, 32)}
                    maxLines={1}
                    truncate="END"
                    style={{
                      fontSize: 9,
                      color: u.timeframe === 'household' ? '#FB923C' : '#FEF08A',
                    }}
                  />
                </FlexWidget>
              </FlexWidget>
            ))}
            {uniqueUnallocated.length === 0 && (
              <TextWidget
                text="• Буфер пуст"
                style={{ fontSize: 8.5, color: '#64748B', marginBottom: 2 }}
              />
            )}

            {/* Секция: Покупки */}
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'duda://shopping' }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginTop: 3,
                marginBottom: 2,
              }}
            >
              <TextWidget
                text={`🛒 ПОКУПКИ (${uniqueShopping.length})`}
                style={{ fontSize: 9, fontWeight: 'bold', color: '#34D399' }}
              />
            </FlexWidget>

            {uniqueShopping.slice(0, 3).map((item) => (
              <FlexWidget
                key={`shop-${item.id}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#1E293B50',
                  borderRadius: 3,
                  overflow: 'hidden',
                  paddingHorizontal: 4,
                  paddingVertical: 1.5,
                  marginBottom: 2,
                }}
              >
                <FlexWidget
                  clickAction="TOGGLE_SHOPPING"
                  clickActionData={{ itemId: item.id }}
                  style={{ marginRight: 4 }}
                >
                  <TextWidget text="🔘" style={{ fontSize: 9 }} />
                </FlexWidget>
                <FlexWidget
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: 'duda://shopping' }}
                  style={{ flex: 1 }}
                >
                  <TextWidget
                    text={formatFirstLine(`${item.name || ''}${item.quantity ? ` (${item.quantity}${item.unit ? ' ' + item.unit : ''})` : ''}`, 34)}
                    maxLines={1}
                    truncate="END"
                    style={{
                      fontSize: 9,
                      color: '#F1F5F9',
                    }}
                  />
                </FlexWidget>
              </FlexWidget>
            ))}
            {uniqueShopping.length === 0 && (
              <TextWidget
                text="• Список покупок пуст"
                style={{ fontSize: 8.5, color: '#64748B' }}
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
              style={{ marginBottom: 4 }}
            >
              <TextWidget
                text={`📅 Все задачи на сегодня (${uncompletedTasksCount})`}
                style={{ fontSize: 9.5, fontWeight: 'bold', color: '#60A5FA' }}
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
                  style={{ fontSize: 9, color: '#64748B' }}
                />
              </FlexWidget>
            ) : (
              sortedTasks.slice(0, 10).map((t) => (
                <FlexWidget
                  key={`today-full-${t.id}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#1E293B50',
                    borderRadius: 3,
                    overflow: 'hidden',
                    paddingHorizontal: 4,
                    paddingVertical: 2,
                    marginBottom: 2,
                  }}
                >
                  <FlexWidget
                    clickAction="TOGGLE_TASK"
                    clickActionData={{ taskId: t.id }}
                    style={{ marginRight: 4 }}
                  >
                    <TextWidget
                      text={t.is_completed ? '✅' : '⬜'}
                      style={{ fontSize: 9 }}
                    />
                  </FlexWidget>
                  <FlexWidget
                    clickAction="OPEN_URI"
                    clickActionData={{ uri: 'duda://tasks' }}
                    style={{ flex: 1 }}
                  >
                    <TextWidget
                      text={formatFirstLine(t.title, 34)}
                      maxLines={1}
                      truncate="END"
                      style={{
                        fontSize: 9,
                        color: t.is_completed ? '#64748B' : '#E2E8F0',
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
              style={{ marginBottom: 4 }}
            >
              <TextWidget
                text={`📥 Буфер (${uniqueUnallocated.length})`}
                style={{ fontSize: 9.5, fontWeight: 'bold', color: '#FBBF24' }}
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
                  style={{ fontSize: 9, color: '#64748B' }}
                />
              </FlexWidget>
            ) : (
              uniqueUnallocated.slice(0, 8).map((u) => (
                <FlexWidget
                  key={`unalloc-full-${u.id}`}
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: 'duda://inbox' }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#1E293B50',
                    borderRadius: 3,
                    overflow: 'hidden',
                    paddingHorizontal: 4,
                    paddingVertical: 2,
                    marginBottom: 2,
                  }}
                >
                  <TextWidget
                    text={u.isInbox ? '📥 ' : (u.timeframe === 'household' ? '🏠 ' : '⏳ ')}
                    style={{ fontSize: 9, marginRight: 4 }}
                  />
                  <FlexWidget style={{ flex: 1 }}>
                    <TextWidget
                      text={formatFirstLine(u.title, 32)}
                      maxLines={1}
                      truncate="END"
                      style={{
                        fontSize: 9,
                        color: u.timeframe === 'household' ? '#FB923C' : '#FEF08A',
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
              style={{ marginBottom: 4 }}
            >
              <TextWidget
                text={`🛒 Список покупок (${uniqueShopping.length})`}
                style={{ fontSize: 9.5, fontWeight: 'bold', color: '#34D399' }}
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
                  style={{ fontSize: 9, color: '#64748B' }}
                />
              </FlexWidget>
            ) : (
              uniqueShopping.slice(0, 8).map((item) => (
                <FlexWidget
                  key={`shop-full-${item.id}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#1E293B50',
                    borderRadius: 3,
                    overflow: 'hidden',
                    paddingHorizontal: 4,
                    paddingVertical: 2,
                    marginBottom: 2,
                  }}
                >
                  <FlexWidget
                    clickAction="TOGGLE_SHOPPING"
                    clickActionData={{ itemId: item.id }}
                    style={{ marginRight: 4 }}
                  >
                    <TextWidget text="🔘" style={{ fontSize: 9 }} />
                  </FlexWidget>
                  <FlexWidget
                    clickAction="OPEN_URI"
                    clickActionData={{ uri: 'duda://shopping' }}
                    style={{ flex: 1 }}
                  >
                    <TextWidget
                      text={formatFirstLine(`${item.name || ''}${item.quantity ? ` (${item.quantity}${item.unit ? ' ' + item.unit : ''})` : ''}`, 34)}
                      maxLines={1}
                      truncate="END"
                      style={{ fontSize: 9, color: '#E2E8F0' }}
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
