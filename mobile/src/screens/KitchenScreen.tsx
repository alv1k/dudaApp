import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TextInput,
  Modal,
} from 'react-native';
import { RecipesAPI, PantryAPI, ShoppingAPI } from '../api/client';

type RecipeCategory = 'all' | 'soup' | 'main' | 'drinks' | 'sauce' | 'dessert';
type AvailabilityFilter = 'all' | 'can_cook' | 'almost_cook' | 'favorites';

export function KitchenScreen() {
  const [activeTab, setActiveTab] = useState<'recipes' | 'pantry'>('recipes');
  const [recipes, setRecipes] = useState<any[]>([]);
  const [pantryItems, setPantryItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingRecipes, setSyncingRecipes] = useState(false);

  // Фильтры рецептов
  const [selectedCategory, setSelectedCategory] = useState<RecipeCategory>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');

  // Модалка добавления продукта в кладовую
  const [addPantryModal, setAddPantryModal] = useState(false);
  const [newPantryName, setNewPantryName] = useState('');
  const [newPantryQty, setNewPantryQty] = useState('1');
  const [newPantryUnit, setNewPantryUnit] = useState('шт');
  const [newPantryCategory, setNewPantryCategory] = useState('Бакалея');

  useEffect(() => {
    if (activeTab === 'recipes') {
      loadRecipes();
    } else {
      loadPantry();
    }
  }, [activeTab, selectedCategory, availabilityFilter]);

  const loadRecipes = async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (selectedCategory !== 'all') {
        params.category = selectedCategory;
      }
      if (availabilityFilter === 'can_cook') {
        params.canCookOnly = true;
      } else if (availabilityFilter === 'almost_cook') {
        params.maxMissing = 2;
      } else if (availabilityFilter === 'favorites') {
        params.favoriteOnly = true;
      }

      const data = await RecipesAPI.getAll(params);
      console.warn('KitchenScreen loadRecipes result count:', data?.length, 'sample:', JSON.stringify(data?.[0]));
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

  const handleSyncOnlineCatalog = async () => {
    try {
      setSyncingRecipes(true);
      await RecipesAPI.syncOnlineCatalog();
      await loadRecipes();
      Alert.alert('Успешно', 'Каталог рецептов обновлен и сопоставлен с кладовой!');
    } catch (e) {
      console.warn('Error syncing recipes catalog:', e);
      Alert.alert('Ошибка', 'Не удалось загрузить каталог из сети');
    } finally {
      setSyncingRecipes(false);
    }
  };

  const handleToggleFavorite = async (recipe: any) => {
    // Оптимистичное обновление
    setRecipes((prev) =>
      prev.map((r) => (r.id === recipe.id ? { ...r, is_favorite: !r.is_favorite } : r))
    );
    try {
      await RecipesAPI.toggleFavorite(recipe.id);
      loadRecipes();
    } catch (e) {
      console.warn('Error toggling favorite:', e);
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

  const handleAddMissingToShopping = async (recipe: any) => {
    try {
      const missing = recipe.missing_ingredients || [];
      if (missing.length === 0) return;

      for (const itemStr of missing) {
        // Парсим строку вида "Масло сливочное (20 г)"
        const match = itemStr.match(/^(.+?)\s*\(([\d.]+)\s*(\S+)\)$/);
        if (match) {
          const [, name, qty, unit] = match;
          await ShoppingAPI.create(name.trim(), parseFloat(qty) || 1, unit, 'Продукты');
        } else {
          await ShoppingAPI.create(itemStr.trim(), 1, 'шт', 'Продукты');
        }
      }

      Alert.alert(
        'Добавлено в покупки! 🛒',
        `Недостающие продукты для «${recipe.title}» (${missing.length} шт.) добавлены в ваш список покупок.`
      );
    } catch (e) {
      console.warn('Error adding missing to shopping:', e);
      Alert.alert('Ошибка', 'Не удалось добавить недостающее в покупки');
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

  const handleDeletePantryItem = (id: number, name: string) => {
    Alert.alert(
      'Удаление продукта',
      `Удалить «${name}» из запасов кладовой?`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            setPantryItems((prev) => prev.filter((p) => p.id !== id));
            try {
              await PantryAPI.delete(id);
              loadPantry();
            } catch (e) {
              console.warn('Error deleting pantry item:', e);
            }
          },
        },
      ]
    );
  };

  const handleAddPantrySubmit = async () => {
    const trimmed = newPantryName.trim();
    if (!trimmed) return;

    try {
      await PantryAPI.create({
        name: trimmed,
        quantity: parseFloat(newPantryQty) || 1,
        unit: newPantryUnit.trim() || 'шт',
        category: newPantryCategory,
      });
      setNewPantryName('');
      setAddPantryModal(false);
      loadPantry();
    } catch (e) {
      console.warn('Error adding pantry item:', e);
    }
  };

  const getCategoryLabel = (cat: string) => {
    switch (cat) {
      case 'soup':
        return '🍲 Суп';
      case 'main':
        return '🍛 Второе';
      case 'drinks':
        return '☕ Напиток';
      case 'sauce':
        return '🥣 Соус';
      case 'dessert':
        return '🍰 Десерт';
      default:
        return '🍲 Блюдо';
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
            🥫 Кладовая ({pantryItems.length})
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'recipes' ? (
        <>
          {/* Верхняя панель: чипсы категорий блюд */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoryScroll}
            contentContainerStyle={styles.categoryContainer}
          >
            <TouchableOpacity
              style={[styles.catChip, selectedCategory === 'all' && styles.catChipActive]}
              onPress={() => setSelectedCategory('all')}
            >
              <Text style={[styles.catChipText, selectedCategory === 'all' && styles.catChipTextActive]}>
                📌 Все
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, selectedCategory === 'soup' && styles.catChipActive]}
              onPress={() => setSelectedCategory('soup')}
            >
              <Text style={[styles.catChipText, selectedCategory === 'soup' && styles.catChipTextActive]}>
                🍲 Супы
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, selectedCategory === 'main' && styles.catChipActive]}
              onPress={() => setSelectedCategory('main')}
            >
              <Text style={[styles.catChipText, selectedCategory === 'main' && styles.catChipTextActive]}>
                🍛 Вторые
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, selectedCategory === 'drinks' && styles.catChipActive]}
              onPress={() => setSelectedCategory('drinks')}
            >
              <Text style={[styles.catChipText, selectedCategory === 'drinks' && styles.catChipTextActive]}>
                ☕ Напитки
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, selectedCategory === 'sauce' && styles.catChipActive]}
              onPress={() => setSelectedCategory('sauce')}
            >
              <Text style={[styles.catChipText, selectedCategory === 'sauce' && styles.catChipTextActive]}>
                🥣 Соусы
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, selectedCategory === 'dessert' && styles.catChipActive]}
              onPress={() => setSelectedCategory('dessert')}
            >
              <Text style={[styles.catChipText, selectedCategory === 'dessert' && styles.catChipTextActive]}>
                🍰 Десерты
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {/* Фильтры по наличию продуктов и Избранному */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScroll}
            contentContainerStyle={styles.filterContainer}
          >
            <TouchableOpacity
              style={[styles.availBtn, availabilityFilter === 'all' && styles.availBtnActive]}
              onPress={() => setAvailabilityFilter('all')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'all' && styles.availBtnTextActive]}>
                Все
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.availBtn, availabilityFilter === 'favorites' && styles.availBtnActiveFav]}
              onPress={() => setAvailabilityFilter(availabilityFilter === 'favorites' ? 'all' : 'favorites')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'favorites' && styles.availBtnTextActiveFav]}>
                ⭐ Избранное
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.availBtn, availabilityFilter === 'can_cook' && styles.availBtnActiveGreen]}
              onPress={() => setAvailabilityFilter(availabilityFilter === 'can_cook' ? 'all' : 'can_cook')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'can_cook' && styles.availBtnTextActiveGreen]}>
                🟢 Хватает
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.availBtn, availabilityFilter === 'almost_cook' && styles.availBtnActiveYellow]}
              onPress={() => setAvailabilityFilter(availabilityFilter === 'almost_cook' ? 'all' : 'almost_cook')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'almost_cook' && styles.availBtnTextActiveYellow]}>
                🟡 Не хватает 1-2
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.syncBtn}
              onPress={handleSyncOnlineCatalog}
              disabled={syncingRecipes}
            >
              {syncingRecipes ? (
                <ActivityIndicator size="small" color="#38BDF8" />
              ) : (
                <Text style={styles.syncBtnText}>🔄 Из сети</Text>
              )}
            </TouchableOpacity>
          </ScrollView>

          {loading ? (
            <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={recipes}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={{ paddingBottom: 40 }}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>Рецептов в этой категории не найдено</Text>
                  <TouchableOpacity style={styles.emptySyncBtn} onPress={handleSyncOnlineCatalog}>
                    <Text style={styles.emptySyncBtnText}>🔄 Загрузить каталог рецептов из сети</Text>
                  </TouchableOpacity>
                </View>
              }
              renderItem={({ item }) => {
                const missingCount = item.missing_ingredients_count ?? 0;
                const canCook = item.can_cook || missingCount === 0;
                const isAlmost = !canCook && missingCount <= 2;

                return (
                  <View style={styles.recipeCard}>
                    {/* Шапка карточки: категория, заголовок и кнопка Избранного */}
                    <View style={styles.recipeHeader}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                          <Text style={styles.categoryBadge}>{getCategoryLabel(item.category)}</Text>
                          <Text style={styles.prepTime}>⏱ {item.prep_time_minutes} мин</Text>
                        </View>
                        <Text style={styles.recipeTitle}>{item.title}</Text>
                      </View>

                      <TouchableOpacity
                        style={styles.favBtn}
                        onPress={() => handleToggleFavorite(item)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={[styles.favStar, item.is_favorite ? styles.favStarActive : styles.favStarInactive]}>
                          ★
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.recipeDesc}>{item.description}</Text>

                    {/* Статус наличия продуктов в кладовой */}
                    <View style={styles.statusBadgeRow}>
                      {canCook ? (
                        <View style={[styles.statusBadge, styles.statusSuccess]}>
                          <Text style={styles.statusSuccessText}>🟢 Хватает всех продуктов</Text>
                        </View>
                      ) : isAlmost ? (
                        <View style={[styles.statusBadge, styles.statusWarning]}>
                          <Text style={styles.statusWarningText}>🟡 Рекомендуется: не хватает {missingCount} прод.</Text>
                        </View>
                      ) : (
                        <View style={[styles.statusBadge, styles.statusDanger]}>
                          <Text style={styles.statusDangerText}>🔴 Не хватает {missingCount} прод.</Text>
                        </View>
                      )}
                    </View>

                    {/* Детальный список ингредиентов с сопоставлением из кладовой */}
                    <View style={styles.ingredientsBox}>
                      <Text style={styles.ingredientsTitle}>Ингредиенты:</Text>
                      {item.ingredients && item.ingredients.map((ing: any) => {
                        const isAvailable =
                          item.available_ingredients &&
                          item.available_ingredients.some((a: string) => a.toLowerCase().includes(ing.name.toLowerCase()));

                        return (
                          <View key={ing.id || ing.name} style={styles.ingredientRow}>
                            <Text style={isAvailable ? styles.ingCheckGood : styles.ingCheckMissing}>
                              {isAvailable ? '✓' : '✕'}
                            </Text>
                            <Text style={[styles.ingredientItem, !isAvailable && styles.ingredientMissingText]}>
                              {ing.name}: {ing.quantity} {ing.unit}
                            </Text>
                          </View>
                        );
                      })}
                    </View>

                    {/* Кнопки действий: Приготовить или Докупить в список покупок */}
                    <View style={styles.actionRow}>
                      {canCook ? (
                        <TouchableOpacity
                          style={styles.cookBtn}
                          onPress={() => handleCook(item)}
                        >
                          <Text style={styles.cookBtnText}>👨‍🍳 Приготовить и списать остатки</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={styles.buyBtn}
                          onPress={() => handleAddMissingToShopping(item)}
                        >
                          <Text style={styles.buyBtnText}>
                            🛒 Добавить недостающее в покупки ({missingCount})
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              }}
            />
          )}
        </>
      ) : (
        <>
          {/* Вкладка Кладовая */}
          <View style={styles.pantryHeaderRow}>
            <Text style={styles.subTitle}>Остатки мясных продуктов, круп, масла, сахара</Text>
            <TouchableOpacity style={styles.addPantryBtn} onPress={() => setAddPantryModal(true)}>
              <Text style={styles.addPantryBtnText}>+ Продукт</Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={pantryItems}
              keyExtractor={(item) => item.id.toString()}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 40 }}
              renderItem={({ item }) => (
                <View style={styles.pantryCard}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={styles.pantryName}>{item.name}</Text>
                      {item.is_low && (
                        <Text style={styles.lowBadge}>🔴 Мало</Text>
                      )}
                    </View>
                    <Text style={styles.pantryQty}>
                      Остаток: {item.quantity} {item.unit} • {item.category || 'Запас'}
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

                    {/* Кнопка удаления продукта из кладовой */}
                    <TouchableOpacity
                      style={styles.deletePantryBtn}
                      onPress={() => handleDeletePantryItem(item.id, item.name)}
                    >
                      <Text style={styles.deleteIcon}>🗑️</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />
          )}

          {/* Модальное окно быстрого добавления в кладовую */}
          <Modal visible={addPantryModal} transparent animationType="fade">
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>🥫 Новый продукт в кладовую</Text>

                <TextInput
                  style={styles.modalInput}
                  placeholder="Название (например, Рис басмати)"
                  placeholderTextColor="#94A3B8"
                  value={newPantryName}
                  onChangeText={setNewPantryName}
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1 }]}
                    placeholder="Количество"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    value={newPantryQty}
                    onChangeText={setNewPantryQty}
                  />
                  <TextInput
                    style={[styles.modalInput, { width: 80 }]}
                    placeholder="Ед. (г/л/шт)"
                    placeholderTextColor="#94A3B8"
                    value={newPantryUnit}
                    onChangeText={setNewPantryUnit}
                  />
                </View>

                <TextInput
                  style={styles.modalInput}
                  placeholder="Категория (Бакалея, Мясо, Молочные)"
                  placeholderTextColor="#94A3B8"
                  value={newPantryCategory}
                  onChangeText={setNewPantryCategory}
                />

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: '#334155' }]}
                    onPress={() => setAddPantryModal(false)}
                  >
                    <Text style={{ color: '#FFFFFF' }}>Отмена</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: '#3B82F6', flex: 1 }]}
                    onPress={handleAddPantrySubmit}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: 'bold' }}>Сохранить</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 14 },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#F8FAFC', marginBottom: 12 },
  subTitle: { fontSize: 12, color: '#94A3B8', flex: 1 },
  pantryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  addPantryBtn: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  addPantryBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#3B82F6' },
  tabText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF', fontWeight: 'bold' },

  // Чипсы категорий
  categoryScroll: { height: 44, flexGrow: 0, flexShrink: 0, marginBottom: 8 },
  categoryContainer: { gap: 8, paddingHorizontal: 2, alignItems: 'center' },
  catChip: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catChipActive: { backgroundColor: '#2563EB', borderColor: '#60A5FA' },
  catChipText: { color: '#94A3B8', fontSize: 13, fontWeight: '600', includeFontPadding: false },
  catChipTextActive: { color: '#FFFFFF', fontWeight: 'bold' },

  // Фильтры доступности
  filterScroll: { height: 44, flexGrow: 0, flexShrink: 0, marginBottom: 12 },
  filterContainer: { gap: 8, paddingHorizontal: 2, alignItems: 'center' },
  availBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  availBtnActive: { backgroundColor: '#334155', borderColor: '#94A3B8' },
  availBtnActiveFav: { backgroundColor: '#854D0E', borderColor: '#FACC15' },
  availBtnActiveGreen: { backgroundColor: '#064E3B', borderColor: '#10B981' },
  availBtnActiveYellow: { backgroundColor: '#78350F', borderColor: '#F59E0B' },
  availBtnText: { color: '#94A3B8', fontSize: 12, fontWeight: '600', includeFontPadding: false },
  availBtnTextActive: { color: '#FFFFFF' },
  availBtnTextActiveFav: { color: '#FEF08A', fontWeight: 'bold' },
  availBtnTextActiveGreen: { color: '#6EE7B7', fontWeight: 'bold' },
  availBtnTextActiveYellow: { color: '#FDE68A', fontWeight: 'bold' },
  syncBtn: {
    height: 38,
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '600', includeFontPadding: false },

  // Карточка рецепта
  recipeCard: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  recipeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  categoryBadge: {
    fontSize: 10,
    color: '#38BDF8',
    backgroundColor: '#0C4A6E',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 6,
    fontWeight: '600',
  },
  prepTime: { color: '#64748B', fontSize: 11 },
  recipeTitle: { fontSize: 15, fontWeight: 'bold', color: '#FFFFFF', marginTop: 2 },
  favBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favStar: {
    fontSize: 24,
    lineHeight: 26,
    includeFontPadding: false,
  },
  favStarActive: {
    color: '#FACC15',
  },
  favStarInactive: {
    color: '#64748B',
  },
  recipeDesc: { color: '#94A3B8', fontSize: 12, marginTop: 4, lineHeight: 16 },

  // Статус бейджи
  statusBadgeRow: { marginTop: 6 },
  statusBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, alignSelf: 'flex-start' },
  statusSuccess: { backgroundColor: '#064E3B' },
  statusSuccessText: { color: '#34D399', fontSize: 11, fontWeight: 'bold' },
  statusWarning: { backgroundColor: '#78350F' },
  statusWarningText: { color: '#FBBF24', fontSize: 11, fontWeight: 'bold' },
  statusDanger: { backgroundColor: '#450A0A' },
  statusDangerText: { color: '#F87171', fontSize: 11, fontWeight: '600' },

  // Ингредиенты
  ingredientsBox: {
    marginTop: 8,
    padding: 8,
    backgroundColor: '#0B0F19',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  ingredientsTitle: { color: '#94A3B8', fontSize: 11, fontWeight: 'bold', marginBottom: 4 },
  ingredientRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  ingCheckGood: { color: '#10B981', fontSize: 12, fontWeight: 'bold', marginRight: 6 },
  ingCheckMissing: { color: '#EF4444', fontSize: 11, fontWeight: 'bold', marginRight: 6 },
  ingredientItem: { color: '#E2E8F0', fontSize: 12 },
  ingredientMissingText: { color: '#FDA4AF' },

  // Кнопки действий рецепта
  actionRow: { marginTop: 10 },
  cookBtn: {
    backgroundColor: '#10B981',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  cookBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' },
  buyBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  buyBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' },

  // Кладовая
  pantryCard: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  pantryName: { fontSize: 14, fontWeight: 'bold', color: '#FFFFFF', marginRight: 6 },
  lowBadge: { fontSize: 10, color: '#F87171', fontWeight: 'bold' },
  pantryQty: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  qtyControls: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  adjustBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
  },
  adjustBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  deletePantryBtn: {
    padding: 6,
    marginLeft: 4,
  },
  deleteIcon: { fontSize: 14 },

  emptyBox: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyText: { color: '#64748B', fontSize: 13, textAlign: 'center', marginBottom: 12 },
  emptySyncBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  emptySyncBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '600' },

  // Модалка
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  modalTitle: { fontSize: 16, fontWeight: 'bold', color: '#FFFFFF', marginBottom: 12 },
  modalInput: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 8,
    fontSize: 13,
  },
  modalBtn: {
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
});
