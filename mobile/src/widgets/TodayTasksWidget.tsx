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
  items?: ShoppingItem[]; // Совместимость с предыдущим ShoppingListWidgetProps
}

/**
 * Единый объединенный виджет рабочего стола Android:
 * Отображает:
 * 1. Дела на сегодня (с интерактивной отметкой выполнения)
 * 2. Нераспределенные таски и записи из буфера (с быстрым переходом к распределению)
 * 3. Список покупок (с интерактивным вычеркиванием)
 * Поддерживает интерактивное переключение вкладок прямо с виджета (Все / Сегодня / Нераспред. / Покупки)
 */
export function TodayTasksWidget({
  activeTab = 'all',
  tasks = [],
  unallocated = [],
  shoppingItems = [],
  items = [],
}: CombinedWidgetProps) {
  // Поддержка переданного списка покупок через shoppingItems или items
  const actualShopping = shoppingItems.length > 0 ? shoppingItems : items;
  const uncompletedTasks = tasks.filter((t) => !t.is_completed);
  const uncompletedShopping = actualShopping.filter((s) => !s.is_bought);

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0F172A',
        borderRadius: 5,
        padding: 10,
        flexDirection: 'column',
      }}
    >
      {/* 1. Навигационные вкладки: Все / Сегодня / Нераспред. / Покупки */}
      <FlexWidget
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
          backgroundColor: '#0B0F19',
          borderRadius: 5,
          padding: 3,
        }}
      >
        {/* Вкладка 1: Все */}
        <FlexWidget
          clickAction="SELECT_TAB"
          clickActionData={{ tab: 'all' }}
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: activeTab === 'all' ? '#3B82F6' : '#00000000',
            borderRadius: 5,
            paddingVertical: 5,
            marginHorizontal: 1,
          }}
        >
          <TextWidget
            text="📌 Все"
            style={{
              fontSize: 12,
              fontWeight: 'bold',
              color: activeTab === 'all' ? '#FFFFFF' : '#94A3B8',
            }}
          />
        </FlexWidget>

        {/* Вкладка 2: Сегодня */}
        <FlexWidget
          clickAction="SELECT_TAB"
          clickActionData={{ tab: 'today' }}
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: activeTab === 'today' ? '#3B82F6' : '#00000000',
            borderRadius: 5,
            paddingVertical: 5,
            marginHorizontal: 1,
          }}
        >
          <TextWidget
            text={`📅 (${uncompletedTasks.length})`}
            style={{
              fontSize: 12,
              fontWeight: 'bold',
              color: activeTab === 'today' ? '#FFFFFF' : '#94A3B8',
            }}
          />
        </FlexWidget>

        {/* Вкладка 3: Нераспределенные */}
        <FlexWidget
          clickAction="SELECT_TAB"
          clickActionData={{ tab: 'unallocated' }}
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: activeTab === 'unallocated' ? '#F59E0B' : '#00000000',
            borderRadius: 5,
            paddingVertical: 5,
            marginHorizontal: 1,
          }}
        >
          <TextWidget
            text={`📥 (${unallocated.length})`}
            style={{
              fontSize: 12,
              fontWeight: 'bold',
              color: activeTab === 'unallocated' ? '#FFFFFF' : '#94A3B8',
            }}
          />
        </FlexWidget>

        {/* Вкладка 4: Покупки */}
        <FlexWidget
          clickAction="SELECT_TAB"
          clickActionData={{ tab: 'shopping' }}
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: activeTab === 'shopping' ? '#10B981' : '#00000000',
            borderRadius: 5,
            paddingVertical: 5,
            marginHorizontal: 1,
          }}
        >
          <TextWidget
            text={`🛒 (${uncompletedShopping.length})`}
            style={{
              fontSize: 12,
              fontWeight: 'bold',
              color: activeTab === 'shopping' ? '#FFFFFF' : '#94A3B8',
            }}
          />
        </FlexWidget>
      </FlexWidget>

      {/* 2. Контентная область в зависимости от активной вкладки */}

      {/* РЕЖИМ 1: "ВСЕ" (Сводный виджет по 3 секциям) */}
      {activeTab === 'all' && (
        <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
          {/* Секция: Дела на сегодня */}
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 4,
            }}
          >
            <TextWidget
              text="📅 СЕГОДНЯ"
              style={{ fontSize: 12, fontWeight: 'bold', color: '#60A5FA' }}
            />
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://tasks' }}
              style={{ backgroundColor: '#1E293B', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}
            >
              <TextWidget text="+ Дело" style={{ fontSize: 12, color: '#93C5FD', fontWeight: 'bold' }} />
            </FlexWidget>
          </FlexWidget>
          {tasks.slice(0, 2).map((t) => (
            <FlexWidget
              key={`task-${t.id}`}
              clickAction="TOGGLE_TASK"
              clickActionData={{ taskId: t.id }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#1E293B',
                borderRadius: 5,
                paddingHorizontal: 8,
                paddingVertical: 5,
                marginBottom: 4,
              }}
            >
              <TextWidget text={t.is_completed ? '✅' : '⬜'} style={{ fontSize: 12, marginRight: 6 }} />
              <TextWidget
                text={t.title}
                style={{
                  fontSize: 12,
                  color: t.is_completed ? '#64748B' : '#F1F5F9',
                }}
              />
            </FlexWidget>
          ))}
          {tasks.length === 0 && (
            <TextWidget text="Дел на сегодня нет" style={{ fontSize: 12, color: '#64748B', marginBottom: 4 }} />
          )}

          {/* Секция: Нераспределенные таски и записи */}
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 4,
              marginBottom: 4,
            }}
          >
            <TextWidget
              text="📥 НЕРАСПРЕДЕЛЕННЫЕ"
              style={{ fontSize: 12, fontWeight: 'bold', color: '#FBBF24' }}
            />
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://inbox' }}
              style={{ backgroundColor: '#1E293B', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}
            >
              <TextWidget text="Буфер" style={{ fontSize: 12, color: '#FDE68A', fontWeight: 'bold' }} />
            </FlexWidget>
          </FlexWidget>
          {unallocated.slice(0, 2).map((u) => (
            <FlexWidget
              key={`unallocated-${u.id}`}
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://inbox' }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#1E293B',
                borderRadius: 5,
                paddingHorizontal: 8,
                paddingVertical: 5,
                marginBottom: 4,
              }}
            >
              <TextWidget text={u.isInbox ? '📥 ' : '⏳ '} style={{ fontSize: 12, marginRight: 6 }} />
              <TextWidget
                text={u.title}
                style={{
                  fontSize: 12,
                  color: '#FEF08A',
                }}
              />
            </FlexWidget>
          ))}
          {unallocated.length === 0 && (
            <TextWidget text="Все записи распределены" style={{ fontSize: 12, color: '#64748B', marginBottom: 4 }} />
          )}

          {/* Секция: Покупки */}
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 4,
              marginBottom: 4,
            }}
          >
            <TextWidget
              text="🛒 ПОКУПКИ"
              style={{ fontSize: 12, fontWeight: 'bold', color: '#34D399' }}
            />
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://shopping' }}
              style={{ backgroundColor: '#1E293B', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}
            >
              <TextWidget text="+ Товар" style={{ fontSize: 12, color: '#A7F3D0', fontWeight: 'bold' }} />
            </FlexWidget>
          </FlexWidget>
          {actualShopping.filter((s) => !s.is_bought).slice(0, 2).map((item) => (
            <FlexWidget
              key={`shop-${item.id}`}
              clickAction="TOGGLE_SHOPPING"
              clickActionData={{ itemId: item.id }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#1E293B',
                borderRadius: 5,
                paddingHorizontal: 8,
                paddingVertical: 5,
                marginBottom: 3,
              }}
            >
              <TextWidget text="🔘" style={{ fontSize: 12, marginRight: 6 }} />
              <TextWidget
                text={`${item.name} (${item.quantity} ${item.unit})`}
                style={{
                  fontSize: 12,
                  color: '#F1F5F9',
                }}
              />
            </FlexWidget>
          ))}
          {actualShopping.filter((s) => !s.is_bought).length === 0 && (
            <TextWidget text="Список покупок пуст" style={{ fontSize: 12, color: '#64748B' }} />
          )}
        </FlexWidget>
      )}

      {/* РЕЖИМ 2: "СЕГОДНЯ" */}
      {activeTab === 'today' && (
        <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <TextWidget
              text="📅 Дела на сегодня"
              style={{ fontSize: 12, fontWeight: 'bold', color: '#F8FAFC' }}
            />
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://tasks' }}
              style={{
                backgroundColor: '#3B82F6',
                borderRadius: 5,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <TextWidget text="+ Дело" style={{ fontSize: 12, color: '#FFFFFF', fontWeight: 'bold' }} />
            </FlexWidget>
          </FlexWidget>

          {tasks.length === 0 ? (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://tasks' }}
              style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
            >
              <TextWidget
                text="🎉 Все дела на сегодня выполнены!"
                style={{ fontSize: 12, color: '#64748B' }}
              />
            </FlexWidget>
          ) : (
            tasks.slice(0, 5).map((t) => (
              <FlexWidget
                key={`today-${t.id}`}
                clickAction="TOGGLE_TASK"
                clickActionData={{ taskId: t.id }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#1E293B',
                  borderRadius: 5,
                  padding: 8,
                  marginBottom: 5,
                }}
              >
                <TextWidget text={t.is_completed ? '✅' : '⬜'} style={{ fontSize: 12, marginRight: 8 }} />
                <TextWidget
                  text={t.title}
                  style={{
                    fontSize: 12,
                    color: t.is_completed ? '#64748B' : '#E2E8F0',
                  }}
                />
              </FlexWidget>
            ))
          )}
        </FlexWidget>
      )}

      {/* РЕЖИМ 3: "НЕРАСПРЕДЕЛЕННЫЕ" */}
      {activeTab === 'unallocated' && (
        <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <TextWidget
              text="📥 Нераспределенные"
              style={{ fontSize: 12, fontWeight: 'bold', color: '#F8FAFC' }}
            />
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://inbox' }}
              style={{
                backgroundColor: '#F59E0B',
                borderRadius: 5,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <TextWidget text="+ Запись" style={{ fontSize: 12, color: '#FFFFFF', fontWeight: 'bold' }} />
            </FlexWidget>
          </FlexWidget>

          {unallocated.length === 0 ? (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://inbox' }}
              style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
            >
              <TextWidget
                text="✨ Все записи и мысли распределены!"
                style={{ fontSize: 12, color: '#64748B' }}
              />
            </FlexWidget>
          ) : (
            unallocated.slice(0, 5).map((u) => (
              <FlexWidget
                key={`unalloc-${u.id}`}
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'lifepantry://inbox' }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#1E293B',
                  borderRadius: 5,
                  padding: 8,
                  marginBottom: 5,
                }}
              >
                <TextWidget text={u.isInbox ? '📥 ' : '⏳ '} style={{ fontSize: 12, marginRight: 8 }} />
                <FlexWidget style={{ flex: 1 }}>
                  <TextWidget
                    text={u.title}
                    style={{
                      fontSize: 12,
                      color: '#FEF08A',
                    }}
                  />
                </FlexWidget>
                <TextWidget text="➔" style={{ fontSize: 12, color: '#F59E0B', marginLeft: 4 }} />
              </FlexWidget>
            ))
          )}
        </FlexWidget>
      )}

      {/* РЕЖИМ 4: "ПОКУПКИ" */}
      {activeTab === 'shopping' && (
        <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <TextWidget
              text="🛒 Список покупок"
              style={{ fontSize: 12, fontWeight: 'bold', color: '#F8FAFC' }}
            />
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://shopping' }}
              style={{
                backgroundColor: '#10B981',
                borderRadius: 5,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <TextWidget text="+ Товар" style={{ fontSize: 12, color: '#FFFFFF', fontWeight: 'bold' }} />
            </FlexWidget>
          </FlexWidget>

          {uncompletedShopping.length === 0 ? (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'lifepantry://shopping' }}
              style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
            >
              <TextWidget
                text="✨ Список покупок пуст!"
                style={{ fontSize: 12, color: '#64748B' }}
              />
            </FlexWidget>
          ) : (
            uncompletedShopping.slice(0, 5).map((item) => (
              <FlexWidget
                key={`shoplist-${item.id}`}
                clickAction="TOGGLE_SHOPPING"
                clickActionData={{ itemId: item.id }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#1E293B',
                  borderRadius: 5,
                  padding: 8,
                  marginBottom: 5,
                }}
              >
                <TextWidget text="🔘" style={{ fontSize: 12, marginRight: 8 }} />
                <TextWidget
                  text={`${item.name} (${item.quantity} ${item.unit})`}
                  style={{
                    fontSize: 12,
                    color: '#E2E8F0',
                  }}
                />
                {item.from_pantry && (
                  <TextWidget text=" 🥫" style={{ fontSize: 12, marginLeft: 4 }} />
                )}
              </FlexWidget>
            ))
          )}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

// Экспорт для совместимости
export { TodayTasksWidget as UnifiedTasksAndShoppingWidget };
