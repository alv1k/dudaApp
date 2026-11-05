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
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { useTheme } from '../theme/ThemeContext';

type RecipeCategory = 'all' | 'soup' | 'main' | 'drinks' | 'sauce' | 'dessert';
type AvailabilityFilter = 'all' | 'can_cook' | 'almost_cook' | 'favorites';

export function KitchenScreen() {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<'recipes' | 'pantry'>('recipes');
  const [recipes, setRecipes] = useState<any[]>([]);
  const [pantryItems, setPantryItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingRecipes, setSyncingRecipes] = useState(false);

  // Фильтры рецептов
  const [selectedCategory, setSelectedCategory] = useState<RecipeCategory>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');

  // AI Шеф-повар (agy-inference)
  const [chefModalVisible, setChefModalVisible] = useState(false);
  const [chefLoading, setChefLoading] = useState(false);
  const [chefStage, setChefStage] = useState<string>('');
  const [chefProgress, setChefProgress] = useState<number>(0);
  const [chefAdvice, setChefAdvice] = useState<any>(null);

  // Модалка добавления продукта в кладовую
  const [addPantryModal, setAddPantryModal] = useState(false);
  const [newPantryName, setNewPantryName] = useState('');
  const [newPantryQty, setNewPantryQty] = useState('');
  const [newPantryUnit, setNewPantryUnit] = useState<'кг' | 'мл' | 'шт'>('шт');

  useEffect(() => {
    // При открытии экрана Кухня сразу дергаем API кладовой для установки счетчика
    loadPantry(true);
  }, []);

  useEffect(() => {
    if (activeTab === 'recipes') {
      loadRecipes();
    } else {
      loadPantry(false);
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
      console.log('KitchenScreen loadRecipes count:', data?.length, 'top recipe:', data?.[0]?.title);
      setRecipes(data);
    } catch (e) {
      console.warn('Error loading recipes:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadPantry = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await PantryAPI.getAll();
      console.log(data, 'data here');
      setPantryItems(data || []);
    } catch (e) {
      console.warn('Error loading pantry:', e);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleSyncOnlineCatalog = async () => {
    try {
      setSyncingRecipes(true);
      await RecipesAPI.syncOnlineCatalog();
      await loadRecipes();
      loadPantry(true);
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
      loadPantry(true);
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

  const handleAskAIChef = async () => {
    try {
      setChefLoading(true);
      setChefStage('Анализ запасов кладовой...');
      setChefProgress(20);
      let itemsToUse = pantryItems;
      if (!itemsToUse || itemsToUse.length === 0) {
        itemsToUse = await PantryAPI.getAll();
        if (Array.isArray(itemsToUse) && itemsToUse.length > 0) {
          setPantryItems(itemsToUse);
        }
      }
      const data = await PantryAPI.getAIChefAdvice(itemsToUse, (stage, progress) => {
        setChefStage(stage);
        setChefProgress(progress);
      });
      setChefAdvice(data);
      setChefModalVisible(true);
    } catch (e) {
      console.warn('Error asking AI chef:', e);
      Alert.alert('Шеф-повар', 'Не удалось получить советы шефа. Попробуйте еще раз.');
    } finally {
      setChefLoading(false);
      setChefStage('');
      setChefProgress(0);
    }
  };

  const handleSaveChefRecipe = async (idea: any) => {
    try {
      const cleanTitle = (idea.title || '').trim().toLowerCase();
      const existing = recipes.some(
        (r) => (r.title || '').trim().toLowerCase() === cleanTitle
      );
      if (existing) {
        Alert.alert('Уже есть в книге', `Рецепт «${idea.title.trim()}» уже сохранен в вашей кулинарной книге.`);
        return;
      }

      const ingredients = [
        ...(idea.used_pantry_ingredients || []).map((name: string) => ({ name, quantity: 1, unit: 'порц' })),
        ...(idea.missing_ingredients || []).map((name: string) => ({ name, quantity: 1, unit: 'шт' })),
      ];
      await RecipesAPI.create({
        title: idea.title,
        description: `${idea.description || ''}${idea.instructions ? `\n\nПриготовление:\n${idea.instructions}` : ''}`,
        category: idea.category || 'main',
        prep_time_minutes: idea.prep_time_minutes || 20,
        ingredients,
      });
      setChefModalVisible(false);
      Alert.alert('Сохранено! 👨‍🍳', `Рецепт «${idea.title}» добавлен в вашу кулинарную книгу.`);
      loadRecipes();
    } catch (e: any) {
      console.warn('Error saving chef recipe:', e);
      Alert.alert('Внимание', e?.message || 'Не удалось сохранить рецепт.');
    }
  };

  const handleAddChefMissingToShopping = async (idea: any) => {
    try {
      const missing = idea.missing_ingredients || [];
      if (missing.length === 0) {
        Alert.alert('Все есть!', 'Все необходимые продукты для этого блюда уже есть в вашей кладовой!');
        return;
      }
      for (const itemStr of missing) {
        await ShoppingAPI.create(itemStr.trim(), 1, 'шт', 'Продукты');
      }
      Alert.alert('Добавлено! 🛒', `Недостающие продукты (${missing.length} шт.) добавлены в список покупок.`);
    } catch (e) {
      console.warn('Error adding missing to shopping:', e);
      Alert.alert('Ошибка', 'Не удалось добавить в покупки.');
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

    const rawQty = newPantryQty.trim();
    const quantity = rawQty === '' ? null : (parseFloat(rawQty) || null);

    try {
      await PantryAPI.create({
        name: trimmed,
        quantity,
        unit: newPantryUnit,
      });
      setNewPantryName('');
      setNewPantryQty('');
      setAddPantryModal(false);
      loadPantry();
    } catch (e) {
      console.warn('Error adding pantry item:', e);
    }
  };

  const getCategoryLabel = (cat: string) => {
    switch (cat) {
      case 'soup':
        return 'Суп';
      case 'main':
        return 'Второе';
      case 'drinks':
        return 'Напиток';
      case 'sauce':
        return 'Соус';
      case 'dessert':
        return 'Десерт';
      default:
        return 'Блюдо';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        icon="kitchen"
        title="Кухня и Кладовая"
        subtitle="Рецепты, учет запасов и AI Шеф-повар"
      />

      {/* Переключатель вкладок: Рецепты / Кладовая (с отступом gap: 8) */}
      <View style={[styles.tabs, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
        <TouchableOpacity
          style={[
            styles.tab,
            activeTab === 'recipes'
              ? [styles.tabActive, { backgroundColor: colors.isDark ? '#2563EB' : '#3B82F6' }]
              : { backgroundColor: 'transparent' },
          ]}
          onPress={() => setActiveTab('recipes')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppIcon name="soup" size={16} style={{ marginRight: 6 }} color={activeTab === 'recipes' ? '#FFFFFF' : colors.textSecondary} />
            <Text
              style={[
                styles.tabText,
                { color: activeTab === 'recipes' ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              Рецепты
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.tab,
            activeTab === 'pantry'
              ? [styles.tabActive, { backgroundColor: colors.isDark ? '#2563EB' : '#3B82F6' }]
              : { backgroundColor: 'transparent' },
          ]}
          onPress={() => setActiveTab('pantry')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppIcon name="pantry" size={16} style={{ marginRight: 6 }} color={activeTab === 'pantry' ? '#FFFFFF' : colors.textSecondary} />
            <Text
              style={[
                styles.tabText,
                { color: activeTab === 'pantry' ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              Кладовая ({pantryItems.length})
            </Text>
          </View>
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
              style={[styles.catChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, selectedCategory === 'all' && styles.catChipActive]}
              onPress={() => setSelectedCategory('all')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="pin" size={12} style={{ marginRight: 4 }} />
                <Text style={[styles.catChipText, selectedCategory === 'all' && styles.catChipTextActive]}>
                  Все
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, selectedCategory === 'soup' && styles.catChipActive]}
              onPress={() => setSelectedCategory('soup')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="soup" size={12} style={{ marginRight: 4 }} />
                <Text style={[styles.catChipText, selectedCategory === 'soup' && styles.catChipTextActive]}>
                  Супы
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, selectedCategory === 'main' && styles.catChipActive]}
              onPress={() => setSelectedCategory('main')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="meal" size={12} style={{ marginRight: 4 }} />
                <Text style={[styles.catChipText, selectedCategory === 'main' && styles.catChipTextActive]}>
                  Вторые
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, selectedCategory === 'drinks' && styles.catChipActive]}
              onPress={() => setSelectedCategory('drinks')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="coffee" size={12} style={{ marginRight: 4 }} />
                <Text style={[styles.catChipText, selectedCategory === 'drinks' && styles.catChipTextActive]}>
                  Напитки
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, selectedCategory === 'sauce' && styles.catChipActive]}
              onPress={() => setSelectedCategory('sauce')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="sauce" size={12} style={{ marginRight: 4 }} />
                <Text style={[styles.catChipText, selectedCategory === 'sauce' && styles.catChipTextActive]}>
                  Соусы
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.catChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, selectedCategory === 'dessert' && styles.catChipActive]}
              onPress={() => setSelectedCategory('dessert')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="dessert" size={12} style={{ marginRight: 4 }} />
                <Text style={[styles.catChipText, selectedCategory === 'dessert' && styles.catChipTextActive]}>
                  Десерты
                </Text>
              </View>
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
              style={[styles.availBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, availabilityFilter === 'all' && styles.availBtnActive]}
              onPress={() => setAvailabilityFilter('all')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'all' && styles.availBtnTextActive]}>
                Все
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.availBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, availabilityFilter === 'favorites' && styles.availBtnActiveFav]}
              onPress={() => setAvailabilityFilter(availabilityFilter === 'favorites' ? 'all' : 'favorites')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'favorites' && styles.availBtnTextActiveFav]}>
                ⭐ Избранное
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.availBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, availabilityFilter === 'can_cook' && styles.availBtnActiveGreen]}
              onPress={() => setAvailabilityFilter(availabilityFilter === 'can_cook' ? 'all' : 'can_cook')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'can_cook' && styles.availBtnTextActiveGreen]}>
                🟢 Хватает
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.availBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, availabilityFilter === 'almost_cook' && styles.availBtnActiveYellow]}
              onPress={() => setAvailabilityFilter(availabilityFilter === 'almost_cook' ? 'all' : 'almost_cook')}
            >
              <Text style={[styles.availBtnText, availabilityFilter === 'almost_cook' && styles.availBtnTextActiveYellow]}>
                🟡 Не хватает 1-2
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.syncBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}
              onPress={handleSyncOnlineCatalog}
              disabled={syncingRecipes}
            >
              {syncingRecipes ? (
                <ActivityIndicator size="small" color="#38BDF8" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <AppIcon name="refresh" size={13} style={{ marginRight: 4 }} />
                  <Text style={styles.syncBtnText}>Из сети</Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.aiChefSmallBtn, !colors.isDark && { backgroundColor: '#F3E8FF', borderColor: '#A855F7' }]}
              onPress={handleAskAIChef}
              disabled={chefLoading}
            >
              {chefLoading ? (
                <ActivityIndicator size="small" color="#C084FC" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <AppIcon name="sparkles" size={13} style={{ marginRight: 4 }} />
                  <Text style={[styles.aiChefSmallBtnText, !colors.isDark && { color: '#7E22CE' }]}>Шеф-повар</Text>
                </View>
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
                  <Text style={styles.emptyText}>Рецептов пока нет</Text>
                  <TouchableOpacity style={styles.emptySyncBtn} onPress={handleAskAIChef}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <AppIcon name="sparkles" size={15} style={{ marginRight: 6 }} />
                      <Text style={styles.emptySyncBtnText}>Придумать рецепт с Шеф-поваром</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              }
              renderItem={({ item }) => {
                const missingCount = item.missing_ingredients_count ?? 0;
                const canCook = item.can_cook || missingCount === 0;
                const isAlmost = !canCook && missingCount <= 2;

                return (
                  <View style={[styles.recipeCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
                    {/* Шапка карточки: категория, заголовок и кнопка Избранного */}
                    <View style={styles.recipeHeader}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                          <Text style={styles.categoryBadge}>{getCategoryLabel(item.category)}</Text>
                          <Text style={styles.prepTime}>⏱ {item.prep_time_minutes} мин</Text>
                        </View>
                        <Text style={[styles.recipeTitle, { color: colors.textPrimary }]}>{item.title}</Text>
                      </View>

                      <TouchableOpacity
                        style={styles.favBtn}
                        onPress={() => handleToggleFavorite(item)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <AppIcon
                          name={item.is_favorite ? 'star' : 'starEmpty'}
                          size={18}
                        />
                      </TouchableOpacity>
                    </View>

                    <Text style={[styles.recipeDesc, { color: colors.textSecondary }]}>{item.description}</Text>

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
                    <View style={[styles.ingredientsBox, { backgroundColor: colors.cardBgSubtle, borderColor: colors.cardBorder }]}>
                      <Text style={[styles.ingredientsTitle, { color: colors.textSecondary }]}>Ингредиенты:</Text>
                      {item.ingredients && item.ingredients.map((ing: any) => {
                        const isAvailable =
                          item.available_ingredients &&
                          item.available_ingredients.some((a: string) => a.toLowerCase().includes(ing.name.toLowerCase()));

                        return (
                          <View key={ing.id || ing.name} style={styles.ingredientRow}>
                            <Text style={isAvailable ? styles.ingCheckGood : styles.ingCheckMissing}>
                              {isAvailable ? '✓' : '✕'}
                            </Text>
                            <Text style={[styles.ingredientItem, { color: colors.textPrimary }, !isAvailable && styles.ingredientMissingText]}>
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
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <AppIcon name="chef" size={16} style={{ marginRight: 6 }} />
                            <Text style={styles.cookBtnText}>Приготовить и списать остатки</Text>
                          </View>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={styles.buyBtn}
                          onPress={() => handleAddMissingToShopping(item)}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <AppIcon name="cart" size={16} style={{ marginRight: 6 }} />
                            <Text style={styles.buyBtnText}>
                              Добавить недостающее в покупки ({missingCount})
                            </Text>
                          </View>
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
            <Text style={[styles.subTitle, { color: colors.textSecondary }]}>Остатки мясных продуктов, круп, масла, сахара</Text>
            <TouchableOpacity style={styles.addPantryBtn} onPress={() => setAddPantryModal(true)}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="plus" size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.addPantryBtnText}>Продукт</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* AI Шеф-повар карточка */}
          <View style={[styles.aiChefCard, !colors.isDark && { backgroundColor: '#EEF2FF', borderColor: '#818CF8' }]}>
            <View style={styles.aiChefHeader}>
              <Text
                style={[
                  styles.aiChefBadge,
                  chefAdvice?.is_fallback && styles.aiChefBadgeOffline,
                ]}
              >
                {chefAdvice
                  ? chefAdvice.is_fallback
                    ? '⚡ Автономный шеф (оффлайн)'
                    : '🤖 Нейрошеф agy-inference'
                  : '🤖 Нейрошеф agy-inference'}
              </Text>
            </View>
            <View style={styles.aiChefBody}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.aiChefTitle, { color: colors.isDark ? '#FFFFFF' : '#1E1B4B' }]}>Что приготовить из запасов?</Text>
                <Text style={[styles.aiChefDesc, { color: colors.isDark ? '#C7D2FE' : '#4338CA' }]}>
                  Шеф подберет рецепты на основе текущих остатков в вашей кладовой
                </Text>
              </View>
              <TouchableOpacity
                style={styles.aiChefBtn}
                onPress={handleAskAIChef}
                disabled={chefLoading}
              >
                {chefLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.aiChefBtnText}>Спросить </Text>
                    <AppIcon name="bulb" size={14} color="#FFFFFF" />
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {chefLoading && (
              <View style={styles.chefProgressContainer}>
                <View style={styles.chefProgressHeader}>
                  <Text style={styles.chefProgressStage}>
                    {chefStage || 'Подготовка запроса...'}
                  </Text>
                  <Text style={styles.chefProgressPercent}>
                    {chefProgress > 0 ? `${chefProgress}%` : ''}
                  </Text>
                </View>
                <View style={styles.chefProgressBarBg}>
                  <View style={[styles.chefProgressBarFill, { width: `${Math.max(8, chefProgress)}%` }]} />
                </View>
              </View>
            )}
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={pantryItems}
              keyExtractor={(item) => item.id.toString()}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 40 }}
              renderItem={({ item }) => {
                const hasQty = item.quantity !== null && item.quantity !== undefined && !isNaN(Number(item.quantity));
                return (
                  <View style={[styles.pantryCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={[styles.pantryName, { color: colors.textPrimary }]}>{item.name}</Text>
                        {hasQty && item.is_low && (
                          <Text style={styles.lowBadge}>🔴 Мало</Text>
                        )}
                      </View>
                      <Text style={[styles.pantryQty, { color: colors.textSecondary }]}>
                        {hasQty
                          ? `Остаток: ${item.quantity} ${item.unit || 'шт'} • ${item.category || 'Запас'}`
                          : `В наличии (${item.unit || 'шт'}) • ${item.category || 'Запас'}`}
                      </Text>
                    </View>

                    {/* Быстрые кнопки изменения расхода */}
                    <View style={styles.qtyControls}>
                      <TouchableOpacity
                        style={[styles.adjustBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}
                        onPress={() => handleAdjustQuantity(item.id, -0.2)}
                      >
                        <Text style={[styles.adjustBtnText, { color: colors.textPrimary }]}>-</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.adjustBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}
                        onPress={() => handleAdjustQuantity(item.id, +0.5)}
                      >
                        <Text style={[styles.adjustBtnText, { color: colors.textPrimary }]}>+</Text>
                      </TouchableOpacity>

                      {/* Кнопка удаления продукта из кладовой */}
                      <TouchableOpacity
                        style={styles.deletePantryBtn}
                        onPress={() => handleDeletePantryItem(item.id, item.name)}
                      >
                        <AppIcon name="trash" size={15} color="#EF4444" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              }}
            />
          )}

          {/* Модальное окно быстрого добавления в кладовую */}
          <Modal visible={addPantryModal} transparent animationType="fade" onRequestClose={() => setAddPantryModal(false)}>
            <View style={styles.modalOverlay}>
              <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => setAddPantryModal(false)} />
              <View style={[styles.modalContent, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <AppIcon name="pantry" size={18} color="#F59E0B" style={{ marginRight: 8 }} />
                  <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Новый продукт в кладовую</Text>
                </View>

                <TextInput
                  style={[styles.modalInput, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textPrimary }]}
                  placeholder="Название продукта..."
                  placeholderTextColor={colors.textMuted}
                  value={newPantryName}
                  onChangeText={setNewPantryName}
                  multiline={false}
                  numberOfLines={1}
                />

                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1, marginBottom: 0, backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textPrimary }]}
                    placeholder="Остаток (необязательно)"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                    value={newPantryQty}
                    onChangeText={setNewPantryQty}
                    multiline={false}
                    numberOfLines={1}
                  />
                  <View style={[styles.unitSelector, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
                    {(['кг', 'мл', 'шт'] as const).map((u) => (
                      <TouchableOpacity
                        key={u}
                        style={[styles.unitChip, newPantryUnit === u && styles.unitChipActive]}
                        onPress={() => setNewPantryUnit(u)}
                      >
                        <Text style={[styles.unitChipText, { color: colors.textSecondary }, newPantryUnit === u && styles.unitChipTextActive]}>
                          {u}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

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

      {/* Модальное окно AI Шеф-повара */}
      <Modal
        visible={chefModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setChefModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => setChefModalVisible(false)} />
          <View style={[styles.modalContent, styles.chefModalContent, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <View style={styles.chefModalHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <AppIcon name="chef" size={20} color="#3B82F6" style={{ marginRight: 6 }} />
                    <Text style={[styles.chefModalTitle, { color: colors.textPrimary }]}>Шеф-повар Duda</Text>
                  </View>
                  {chefAdvice && (
                    <View
                      style={[
                        styles.chefStatusBadge,
                        chefAdvice.is_fallback ? styles.chefStatusOffline : styles.chefStatusOnline,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chefStatusBadgeText,
                          chefAdvice.is_fallback ? styles.chefStatusOfflineText : styles.chefStatusOnlineText,
                        ]}
                      >
                        {chefAdvice.is_fallback ? 'Автономный шеф (оффлайн)' : 'Нейрошеф agy-inference'}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.chefModalSubtitle, { color: colors.textSecondary }]}>Идеи на основе запасов вашей кладовой</Text>
              </View>
              <TouchableOpacity
                style={[styles.chefCloseBtn, { backgroundColor: colors.inputBg }]}
                onPress={() => setChefModalVisible(false)}
              >
                <AppIcon name="cross" size={14} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.chefModalScroll} showsVerticalScrollIndicator={false}>
              {chefAdvice?.chef_greeting ? (
                <View style={[styles.chefGreetingBox, { backgroundColor: colors.cardBgSubtle }]}>
                  <Text style={[styles.chefGreetingText, { color: colors.textPrimary }]}>{chefAdvice.chef_greeting}</Text>
                </View>
              ) : null}

              {chefAdvice?.ideas && chefAdvice.ideas.length > 0 ? (
                chefAdvice.ideas.map((idea: any, idx: number) => {
                  const hasMissing = idea.missing_ingredients && idea.missing_ingredients.length > 0;
                  return (
                    <View key={idea.id || `idea-${idx}`} style={[styles.chefIdeaCard, { backgroundColor: colors.cardBgSubtle, borderColor: colors.cardBorder }]}>
                      <View style={styles.chefIdeaHeader}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                            <Text style={styles.categoryBadge}>{getCategoryLabel(idea.category)}</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 8 }}>
                              <AppIcon name="hourglass" size={12} color="#94A3B8" style={{ marginRight: 3 }} />
                              <Text style={styles.prepTime}>{idea.prep_time_minutes || 20} мин</Text>
                            </View>
                          </View>
                          <Text style={[styles.chefIdeaTitle, { color: colors.textPrimary }]}>{idea.title}</Text>
                        </View>
                      </View>

                      {idea.description ? (
                        <Text style={[styles.chefIdeaDesc, { color: colors.textSecondary }]}>{idea.description}</Text>
                      ) : null}

                      {/* Ингредиенты из кладовой */}
                      {idea.used_pantry_ingredients && idea.used_pantry_ingredients.length > 0 && (
                        <View style={styles.chefIngBox}>
                          <Text style={styles.chefIngTitle}>Из кладовой:</Text>
                          <Text style={styles.chefIngText}>
                            {idea.used_pantry_ingredients.join(', ')}
                          </Text>
                        </View>
                      )}

                      {/* Недостающие ингредиенты */}
                      {hasMissing && (
                        <View style={styles.chefMissingBox}>
                          <Text style={styles.chefMissingTitle}>Докупить:</Text>
                          <Text style={styles.chefMissingText}>
                            {idea.missing_ingredients.join(', ')}
                          </Text>
                        </View>
                      )}

                      {/* Шаги приготовления */}
                      {idea.instructions ? (
                        <View style={[styles.chefInstructionsBox, { backgroundColor: colors.inputBg }]}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                            <AppIcon name="chef" size={14} color="#94A3B8" style={{ marginRight: 4 }} />
                            <Text style={styles.chefInstructionsTitle}>Приготовление:</Text>
                          </View>
                          <Text style={[styles.chefInstructionsText, { color: colors.textPrimary }]}>{idea.instructions}</Text>
                        </View>
                      ) : null}

                      {/* Кнопки действий */}
                      <View style={styles.chefActionRow}>
                        <TouchableOpacity
                          style={styles.chefSaveBtn}
                          onPress={() => handleSaveChefRecipe(idea)}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <AppIcon name="save" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
                            <Text style={styles.chefSaveBtnText}>В рецепты</Text>
                          </View>
                        </TouchableOpacity>

                        {hasMissing && (
                          <TouchableOpacity
                            style={styles.chefBuyBtn}
                            onPress={() => handleAddChefMissingToShopping(idea)}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                              <AppIcon name="cart" size={13} color="#1E293B" style={{ marginRight: 5 }} />
                              <Text style={styles.chefBuyBtnText}>
                                В покупки ({idea.missing_ingredients.length})
                              </Text>
                            </View>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>Шеф пока не придумал рецептов. Добавьте больше продуктов в кладовую!</Text>
                </View>
              )}

              {chefAdvice?.general_shopping_tip ? (
                <View style={styles.chefTipBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                    <AppIcon name="bulb" size={14} color="#F59E0B" style={{ marginRight: 6 }} />
                    <Text style={styles.chefTipTitle}>Совет шефа:</Text>
                  </View>
                  <Text style={styles.chefTipText}>{chefAdvice.general_shopping_tip}</Text>
                </View>
              ) : null}
            </ScrollView>

            <TouchableOpacity
              style={styles.chefDoneBtn}
              onPress={() => setChefModalVisible(false)}
            >
              <Text style={styles.chefDoneBtnText}>Закрыть</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
    gap: 8,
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
    height: 40,
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 0,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 8,
    fontSize: 13,
    includeFontPadding: false,
  },
  modalBtn: {
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    paddingHorizontal: 16,
  },

  // AI Шеф-повар стили
  aiChefSmallBtn: {
    height: 38,
    backgroundColor: '#3B0764',
    paddingHorizontal: 12,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#9333EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiChefSmallBtnText: { color: '#E9D5FF', fontSize: 12, fontWeight: '700', includeFontPadding: false },

  aiChefCard: {
    backgroundColor: '#1E1B4B',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#4338CA',
  },
  aiChefHeader: { flexDirection: 'row', marginBottom: 6 },
  aiChefBadge: {
    backgroundColor: '#312E81',
    color: '#A5B4FC',
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#4F46E5',
  },
  aiChefBadgeOffline: {
    backgroundColor: '#3B2404',
    color: '#FCD34D',
    borderColor: '#D97706',
  },
  aiChefBody: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  aiChefTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' },
  aiChefDesc: { color: '#C7D2FE', fontSize: 11, marginTop: 2, lineHeight: 15 },
  aiChefBtn: {
    backgroundColor: '#6366F1',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 95,
  },
  aiChefBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' },
  chefProgressContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  chefProgressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  chefProgressStage: {
    color: '#E0E7FF',
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
    marginRight: 8,
  },
  chefProgressPercent: {
    color: '#A5B4FC',
    fontSize: 12,
    fontWeight: '700',
  },
  chefProgressBarBg: {
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  chefProgressBarFill: {
    height: '100%',
    backgroundColor: '#6366F1',
    borderRadius: 3,
  },

  // AI Chef Modal
  chefModalContent: {
    maxHeight: '85%',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
  },
  chefModalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    marginBottom: 10,
  },
  chefModalTitle: { fontSize: 18, fontWeight: 'bold', color: '#F8FAFC' },
  chefModalSubtitle: { fontSize: 12, color: '#94A3B8', marginTop: 2 },
  chefStatusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  chefStatusOnline: {
    backgroundColor: 'rgba(168, 85, 247, 0.15)',
    borderColor: '#A855F7',
  },
  chefStatusOnlineText: {
    color: '#D8B4FE',
  },
  chefStatusOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderColor: '#D97706',
  },
  chefStatusOfflineText: {
    color: '#FCD34D',
  },
  chefStatusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  chefCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chefCloseBtnText: { color: '#94A3B8', fontSize: 14, fontWeight: 'bold' },
  chefModalScroll: { maxHeight: 420 },

  chefGreetingBox: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#6366F1',
  },
  chefGreetingText: { color: '#E2E8F0', fontSize: 12, lineHeight: 17 },

  chefIdeaCard: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  chefIdeaHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  chefIdeaTitle: { fontSize: 15, fontWeight: 'bold', color: '#FFFFFF', marginTop: 2 },
  chefIdeaDesc: { fontSize: 12, color: '#94A3B8', marginBottom: 6, lineHeight: 16 },

  chefIngBox: {
    backgroundColor: '#064E3B22',
    padding: 6,
    borderRadius: 6,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: '#065F46',
  },
  chefIngTitle: { fontSize: 10, fontWeight: 'bold', color: '#34D399', marginBottom: 2 },
  chefIngText: { fontSize: 11, color: '#A7F3D0' },

  chefMissingBox: {
    backgroundColor: '#78350F22',
    padding: 6,
    borderRadius: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#92400E',
  },
  chefMissingTitle: { fontSize: 10, fontWeight: 'bold', color: '#FBBF24', marginBottom: 2 },
  chefMissingText: { fontSize: 11, color: '#FDE68A' },

  chefInstructionsBox: {
    backgroundColor: '#0B0F19',
    padding: 8,
    borderRadius: 6,
    marginVertical: 6,
  },
  chefInstructionsTitle: { fontSize: 10, fontWeight: 'bold', color: '#94A3B8', marginBottom: 2 },
  chefInstructionsText: { fontSize: 11, color: '#CBD5E1', lineHeight: 16 },

  chefActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  chefSaveBtn: {
    flex: 1,
    backgroundColor: '#2563EB',
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: 'center',
  },
  chefSaveBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: 'bold' },
  chefBuyBtn: {
    flex: 1,
    backgroundColor: '#D97706',
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: 'center',
  },
  chefBuyBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: 'bold' },

  chefTipBox: {
    backgroundColor: '#1E1B4B',
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#4F46E5',
  },
  chefTipTitle: { fontSize: 11, fontWeight: 'bold', color: '#A5B4FC', marginBottom: 2 },
  chefTipText: { fontSize: 11, color: '#E0E7FF', lineHeight: 16 },

  chefDoneBtn: {
    backgroundColor: '#334155',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  chefDoneBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },

  // Селектор единиц измерения (кг / мл / шт)
  unitSelector: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 3,
  },
  unitChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 38,
  },
  unitChipActive: {
    backgroundColor: '#3B82F6',
  },
  unitChipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  unitChipTextActive: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});
