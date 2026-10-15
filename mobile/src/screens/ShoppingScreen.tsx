import React, { useState, useEffect } from 'react';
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

export function ShoppingScreen() {
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadShopping();
  }, []);

  const loadShopping = async () => {
    try {
      setLoading(true);
      const data = await ShoppingAPI.getAll();
      setItems(data);
    } catch (e) {
      console.warn('Error loading shopping:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    if (!name.trim()) return;
    try {
      await ShoppingAPI.create(name.trim());
      setName('');
      await loadShopping();
    } catch (e) {
      console.warn('Error adding shopping item:', e);
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await ShoppingAPI.toggle(id);
      await loadShopping();
    } catch (e) {
      console.warn('Error toggling shopping item:', e);
    }
  };

  const handleClearBought = async () => {
    try {
      await ShoppingAPI.clearBought();
      await loadShopping();
    } catch (e) {
      console.warn('Error clearing bought:', e);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🛒 Список покупок</Text>
        <TouchableOpacity style={styles.clearBtn} onPress={handleClearBought}>
          <Text style={styles.clearBtnText}>Очистить купленное</Text>
        </TouchableOpacity>
      </View>

      {/* Быстрое добавление товара */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Что нужно купить (например, молоко, сахар)..."
          placeholderTextColor="#94A3B8"
          value={name}
          onChangeText={setName}
          onSubmitEditing={handleAdd}
        />
        <TouchableOpacity style={styles.addBtn} onPress={handleAdd}>
          <Text style={styles.addBtnText}>+ Купить</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#10B981" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id.toString()}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Список покупок пуст! 🎉</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.card, item.is_bought && styles.cardBought]}
              onPress={() => handleToggle(item.id)}
            >
              <Text style={styles.checkbox}>{item.is_bought ? '✅' : '⚪'}</Text>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.name,
                    item.is_bought && styles.nameBought,
                  ]}
                >
                  {item.name}
                </Text>
                <Text style={styles.qty}>
                  {item.quantity} {item.unit}
                </Text>
              </View>
              {item.from_pantry && (
                <Text style={styles.pantryBadge}>🥫 из кладовой</Text>
              )}
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#F8FAFC' },
  clearBtn: { backgroundColor: '#1E293B', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  clearBtnText: { color: '#94A3B8', fontSize: 11 },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  input: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
  },
  addBtn: {
    backgroundColor: '#10B981',
    borderRadius: 12,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardBought: { opacity: 0.5 },
  checkbox: { fontSize: 18, marginRight: 10 },
  name: { color: '#F1F5F9', fontSize: 15, fontWeight: '500' },
  nameBought: { textDecorationLine: 'line-through', color: '#64748B' },
  qty: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  pantryBadge: { fontSize: 11, color: '#F59E0B', backgroundColor: '#451A03', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 14 },
});
