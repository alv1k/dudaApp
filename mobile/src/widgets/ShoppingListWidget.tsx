import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface ShoppingItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  is_bought: boolean;
  from_pantry?: boolean;
}

interface ShoppingListWidgetProps {
  items: ShoppingItem[];
}

/**
 * Виджет рабочего стола Android: "Список покупок" (4x2 / 4x3)
 * Чеклист для похода в магазин прямо с домашнего экрана
 */
export function ShoppingListWidget({ items = [] }: ShoppingListWidgetProps) {
  const displayItems = items.filter((i) => !i.is_bought).slice(0, 5);

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0F172A',
        borderRadius: 10,
        padding: 16,
        flexDirection: 'column',
      }}
    >
      {/* Заголовок */}
      <FlexWidget
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <FlexWidget clickAction="OPEN_APP" style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget
            text="🛒 Купить в магазине"
            style={{
              fontSize: 16,
              fontWeight: 'bold',
              color: '#F8FAFC',
            }}
          />
        </FlexWidget>

        <FlexWidget
          clickAction="OPEN_APP"
          style={{
            backgroundColor: '#10B981',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <TextWidget
            text="+ Товар"
            style={{ fontSize: 12, color: '#FFFFFF', fontWeight: 'bold' }}
          />
        </FlexWidget>
      </FlexWidget>

      {/* Список товаров */}
      {displayItems.length === 0 ? (
        <FlexWidget
          clickAction="OPEN_APP"
          style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
        >
          <TextWidget
            text="✨ Список покупок пуст!"
            style={{ fontSize: 13, color: '#64748B' }}
          />
        </FlexWidget>
      ) : (
        displayItems.map((item) => (
          <FlexWidget
            key={item.id}
            clickAction="TOGGLE_SHOPPING"
            clickActionData={{ itemId: item.id }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#1E293B',
              borderRadius: 10,
              padding: 9,
              marginBottom: 6,
            }}
          >
            <TextWidget text="🔘" style={{ fontSize: 14, marginRight: 8 }} />
            <TextWidget
              text={`${item.name} (${item.quantity} ${item.unit})`}
              style={{
                fontSize: 13,
                color: '#E2E8F0',
              }}
            />
            {item.from_pantry && (
              <TextWidget
                text=" 🥫"
                style={{ fontSize: 12, marginLeft: 4 }}
              />
            )}
          </FlexWidget>
        ))
      )}
    </FlexWidget>
  );
}
