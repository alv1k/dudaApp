import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { RecipesAPI, PantryAPI } from '../api/client';

export function KitchenScreen() {
  const [activeTab, setActiveTab] = useState<'recipes' | 'pantry'>('recipes');
  const [recipes, setRecipes] = useState<any[]>([]);
  const [pantryItems, setPantryItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [canCookOnly, setCanCookOnly] = useState(false);

  useEffect(() => {
    if (activeTab === 'recipes') {
      loadRecipes();
    } else {
      loadPantry();
    }
  }, [activeTab, canCookOnly]);

  const loadRecipes = async () => {
    try {
      setLoading(true);
      const data = await RecipesAPI.getAll(canCookOnly);
      setRecipes(data);
    } catch (e) {
      console.warn('Error loading recipes:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadPantry = async () => {
    try {
      setLoading(true);
      const data = await PantryAPI.getAll();
      setPantryItems(data);
    } catch (e) {
      console.warn('Error loading pantry:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleCook = async (recipe: any) => {
    try {
      await RecipesAPI.cook(recipe.id);
      Alert.alert('Готово!', `Блюдо «${recipe.title}» приготовлено! Ингредиенты списаны из кладовой.`);
      loadRecipes();
    } catch (e) {
      console.warn('Error cooking recipe:', e);
    }
  };

  const handleAdjustQuantity = async (id: number, delta: number) => {
    try {
      await PantryAPI.adjust(id, delta);
      loadPantry();
    } catch (e) {
      console.warn('Error adjusting pantry item:', e);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.headerTitle}>🍳 Кухня: Рецепты & Кладовая</Text>

      {/* Переключатель вкладок: Рецепты / Кладовая */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'recipes' && styles.tabActive]}
          onPress={() => setActiveTab('recipes')}
        >
          <Text style={[styles.tabText, activeTab === 'recipes' && styles.tabTextActive]}>
            🍲 Рецепты
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'pantry' && styles.tabActive]}
          onPress={() => setActiveTab('pantry')}
        >
          <Text style={[styles.tabText, activeTab === 'pantry' && styles.tabTextActive]}>
            🥫 Кладовая (Запасы)
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'recipes' ? (
        <>
          {/* Фильтр "Могу приготовить прямо сейчас" */}
          <TouchableOpacity
            style={[styles.filterBtn, canCookOnly && styles.filterBtnActive]}
            onPress={() => setCanCookOnly(!canCookOnly)}
          >
            <Text style={[styles.filterBtnText, canCookOnly && styles.filterBtnTextActive]}>
              {canCookOnly ? '✅ Показаны: хватает продуктов из кладовой' : '🔍 Показать только то, что могу приготовить сейчас'}
            </Text>
          </TouchableOpacity>

          {loading ? (
            <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={recipes}
              keyExtractor={(item) => item.id.toString()}
              renderItem={({ item }) => (
                <View style={styles.recipeCard}>
                  <View style={styles.recipeHeader}>
                    <Text style={styles.recipeTitle}>{item.title}</Text>
                    <Text style={[styles.badge, item.can_cook ? styles.badgeSuccess : styles.badgeWarning]}>
                      {item.can_cook ? 'Хватает в кладовой' : 'Не хватает продуктов'}
                    </Text>
                  </View>
                  <Text style={styles.recipeDesc}>{item.description}</Text>
                  <Text style={styles.prepTime}>⏱ Время: {item.prep_time_minutes} мин</Text>

                  {/* Список ингредиентов */}
                  <View style={styles.ingredientsBox}>
                    <Text style={styles.ingredientsTitle}>Ингредиенты:</Text>
                    {item.ingredients.map((ing: any) => (
                      <Text key={ing.id} style={styles.ingredientItem}>
                        • {ing.name}: {ing.quantity} {ing.unit}
                      </Text>
                    ))}
                  </View>

                  <TouchableOpacity
                    style={[styles.cookBtn, !item.can_cook && styles.cookBtnDisabled]}
                    onPress={() => handleCook(item)}
                  >
                    <Text style={styles.cookBtnText}>
                      {item.can_cook ? '👨‍🍳 Приготовить и списать остатки' : 'Купить недостающее'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            />
          )}
        </>
      ) : (
        <>
          {/* Вкладка Кладовая */}
          <Text style={styles.subTitle}>Остатки мясных полуфабрикатов, круп, масла, сахара</Text>
          {loading ? (
            <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={pantryItems}
              keyExtractor={(item) => item.id.toString()}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 30 }}
              renderItem={({ item }) => (
                <View style={styles.pantryCard}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={styles.pantryName}>{item.name}</Text>
                      {item.is_low && (
                        <Text style={styles.lowBadge}>🔴 Заканчивается</Text>
                      )}
                    </View>
                    <Text style={styles.pantryQty}>
                      Остаток: {item.quantity} {item.unit}
                    </Text>
                  </View>

                  {/* Быстрые кнопки изменения расхода */}
                  <View style={styles.qtyControls}>
                    <TouchableOpacity
                      style={styles.adjustBtn}
                      onPress={() => handleAdjustQuantity(item.id, -0.2)}
                    >
                      <Text style={styles.adjustBtnText}>-</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.adjustBtn}
                      onPress={() => handleAdjustQuantity(item.id, +0.5)}
                    >
                      <Text style={styles.adjustBtnText}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 16 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#F8FAFC', marginBottom: 16 },
  subTitle: { fontSize: 13, color: '#94A3B8', marginBottom: 12 },
  tabs: { flexDirection: 'row', backgroundColor: '#1E293B', borderRadius: 12, padding: 4, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#3B82F6' },
  tabText: { color: '#94A3B8', fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF', fontWeight: 'bold' },
  filterBtn: {
    padding: 10,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  filterBtnActive: { borderColor: '#10B981', backgroundColor: '#064E3B' },
  filterBtnText: { color: '#94A3B8', fontSize: 12, textAlign: 'center' },
  filterBtnTextActive: { color: '#A7F3D0', fontWeight: 'bold' },
  recipeCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  recipeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recipeTitle: { fontSize: 16, fontWeight: 'bold', color: '#FFFFFF', flex: 1 },
  badge: { fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  badgeSuccess: { backgroundColor: '#064E3B', color: '#34D399' },
  badgeWarning: { backgroundColor: '#78350F', color: '#FBBF24' },
  recipeDesc: { color: '#94A3B8', fontSize: 13, marginTop: 6 },
  prepTime: { color: '#64748B', fontSize: 12, marginTop: 4 },
  ingredientsBox: { marginTop: 10, padding: 8, backgroundColor: '#0F172A', borderRadius: 8 },
  ingredientsTitle: { color: '#94A3B8', fontSize: 12, fontWeight: 'bold', marginBottom: 4 },
  ingredientItem: { color: '#E2E8F0', fontSize: 12 },
  cookBtn: {
    marginTop: 12,
    backgroundColor: '#3B82F6',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  cookBtnDisabled: { backgroundColor: '#475569' },
  cookBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: 'bold' },
  pantryCard: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 5, // Маленький вертикальный паддинг
    paddingHorizontal: 10,
    marginBottom: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  pantryName: { fontSize: 15, fontWeight: 'bold', color: '#FFFFFF', marginRight: 8 },
  lowBadge: { fontSize: 11, color: '#F87171', fontWeight: '600' },
  pantryQty: { color: '#94A3B8', fontSize: 13, marginTop: 4 },
  qtyControls: { flexDirection: 'row', gap: 6 },
  adjustBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
  },
  adjustBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: 'bold' },
});
