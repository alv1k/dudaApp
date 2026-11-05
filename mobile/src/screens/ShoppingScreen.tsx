import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { ShoppingAPI } from '../api/client';
import { updateAppWidgets } from '../api/widgetSync';
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { copyWithToast } from '../utils/clipboard';
import { useTheme } from '../theme/ThemeContext';

export function ShoppingScreen() {
  const { colors } = useTheme();
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    loadShopping();
  }, []);

  const loadShopping = async () => {
    try {
      setLoading(true);
      const data = await ShoppingAPI.getAll();
      setItems(data);
      updateAppWidgets();
    } catch (e) {
      console.warn('Error loading shopping:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }

    // Оптимистичное добавление в UI (0 мс)
    const tempItem = {
      id: Date.now(),
      name: trimmed,
      quantity: 1,
      unit: 'шт',
      category: 'Разное',
      is_bought: false,
      from_pantry: false,
    };
    setName('');
    setItems((prev) => [tempItem, ...prev]);

    try {
      await ShoppingAPI.create(trimmed);
      await loadShopping();
    } catch (e) {
      console.warn('Error adding shopping item:', e);
    }
  };

  const handleToggle = async (id: number) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, is_bought: !i.is_bought } : i))
    );
    try {
      await ShoppingAPI.toggle(id);
      await loadShopping();
    } catch (e) {
      console.warn('Error toggling shopping item:', e);
    }
  };

  const handleClearBought = async () => {
    setItems((prev) => prev.filter((i) => !i.is_bought));
    try {
      await ShoppingAPI.clearBought();
      await loadShopping();
    } catch (e) {
      console.warn('Error clearing bought:', e);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        icon="cart"
        title="Список покупок"
        subtitle="Продукты, хозтовары и покупки для дома"
        rightElement={
          <TouchableOpacity style={[styles.clearBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder, borderWidth: 1 }]} onPress={handleClearBought}>
            <Text style={[styles.clearBtnText, { color: colors.textSecondary }]}>Очистить купленное</Text>
          </TouchableOpacity>
        }
      />

      {/* Быстрое добавление товара */}
      <View style={styles.inputRow}>
        <TextInput
          ref={inputRef}
          style={[
            styles.input,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          placeholder="Что нужно купить..."
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          onSubmitEditing={handleAdd}
          multiline={false}
          numberOfLines={1}
        />
        <TouchableOpacity style={styles.addBtn} onPress={handleAdd}>
          <AppIcon name="plus" size={13} style={{ marginRight: 4 }} />
          <Text style={styles.addBtnText}>Купить</Text>
        </TouchableOpacity>
      </View>

      {loading && items.length === 0 ? (
        <ActivityIndicator size="large" color="#10B981" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id.toString()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>Список покупок пуст!</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.card,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
                item.is_bought && styles.cardBought,
              ]}
              onPress={() => handleToggle(item.id)}
              onLongPress={() => copyWithToast(item.name, 'Покупка')}
            >
              <AppIcon
                name={item.is_bought ? 'shoppingChecked' : 'shoppingUnchecked'}
                size={20}
                style={{ marginRight: 10 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.name,
                    { color: colors.textPrimary },
                    item.is_bought && styles.nameBought,
                  ]}
                >
                  {item.name}
                </Text>
                <Text style={[styles.qty, { color: colors.textSecondary }]}>
                  {item.quantity} {item.unit}
                </Text>
              </View>
              {item.from_pantry && (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.isDark ? '#134E4A' : '#D1FAE5', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 }}>
                  <AppIcon name="pantry" size={12} style={{ marginRight: 4 }} color={colors.isDark ? '#2DD4BF' : '#047857'} />
                  <Text style={[styles.pantryBadge, { color: colors.isDark ? '#F59E0B' : '#047857', marginLeft: 0 }]}>из кладовой</Text>
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#F8FAFC' },
  clearBtn: { backgroundColor: '#1E293B', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  clearBtnText: { color: '#94A3B8', fontSize: 11 },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  input: {
    flex: 1,
    height: 40,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 0,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
    fontSize: 13,
    includeFontPadding: false,
  },
  addBtn: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 5, // Маленький вертикальный паддинг
    paddingHorizontal: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardBought: { opacity: 0.5 },
  checkbox: { fontSize: 16, marginRight: 8 },
  name: { color: '#F1F5F9', fontSize: 13, fontWeight: '500' },
  nameBought: { textDecorationLine: 'line-through', color: '#64748B' },
  qty: { color: '#94A3B8', fontSize: 11, marginTop: 1 },
  pantryBadge: { color: '#F59E0B', fontSize: 11, marginLeft: 6 },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 13 },
});
