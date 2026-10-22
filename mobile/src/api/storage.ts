import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  INBOX: '@duda:inbox',
  TASKS: '@duda:tasks',
  PANTRY: '@duda:pantry',
  SHOPPING: '@duda:shopping',
  RECIPES: '@duda:recipes',
  SYNC_QUEUE: '@duda:sync_queue',
  TOKEN: '@duda:token',
  USER: '@duda:user',
  NOTIFICATIONS: '@duda:notifications',
};

async function getItemWithFallback(key: string): Promise<string | null> {
  const val = await AsyncStorage.getItem(key);
  if (val !== null) return val;
  const legacyKey = key.replace('@duda:', '@lifepantry:');
  if (legacyKey !== key) {
    const legacyVal = await AsyncStorage.getItem(legacyKey);
    if (legacyVal !== null) {
      await AsyncStorage.setItem(key, legacyVal);
      return legacyVal;
    }
  }
  return null;
}

// Начальные данные для оффлайн-режима, если локальное хранилище пусто
const INITIAL_TASKS = [
  { id: 1, title: 'Забрать посылку в пункте выдачи', timeframe: 'today', is_completed: false, description: '' },
  { id: 2, title: 'Купить свежие овощи и мясо на ужин', timeframe: 'today', is_completed: true, description: '' },
  { id: 3, title: 'Заплатить за коммунальные услуги', timeframe: 'today', is_completed: false, description: '' },
  { id: 4, title: 'Записаться к стоматологу', timeframe: 'soon', is_completed: false, description: '' },
  { id: 5, title: 'Пройти плановое ТО автомобиля', timeframe: '1_6_months', is_completed: false, description: '' },
];

const INITIAL_SHOPPING = [
  { id: 1, name: 'Молоко 3.2%', quantity: 2, unit: 'л', category: 'Молочные продукты', is_bought: false, from_pantry: false },
  { id: 2, name: 'Фарш говяжий', quantity: 800, unit: 'г', category: 'Мясо', is_bought: false, from_pantry: true },
  { id: 3, name: 'Гречневая крупа', quantity: 1, unit: 'пачка', category: 'Бакалея', is_bought: false, from_pantry: true },
  { id: 4, name: 'Масло оливковое', quantity: 1, unit: 'бут', category: 'Бакалея', is_bought: true, from_pantry: false },
];

const INITIAL_PANTRY = [
  { id: 1, name: 'Рис жасмин', category: 'Бакалея', quantity: 900, unit: 'г', min_threshold: 300 },
  { id: 2, name: 'Фарш домашний', category: 'Мясо', quantity: 200, unit: 'г', min_threshold: 400 },
  { id: 3, name: 'Масло сливочное', category: 'Молочные продукты', quantity: 180, unit: 'г', min_threshold: 100 },
  { id: 4, name: 'Макароны твердых сортов', category: 'Бакалея', quantity: 1200, unit: 'г', min_threshold: 400 },
  { id: 5, name: 'Сахар', category: 'Бакалея', quantity: 500, unit: 'г', min_threshold: 200 },
];

const INITIAL_RECIPES = [
  // 1. Напитки (drinks)
  {
    id: 101,
    title: 'Облепиховый чай с медом',
    description: 'Согревающий витаминный напиток с приятной кислинкой',
    category: 'drinks',
    prep_time_minutes: 10,
    is_favorite: false,
    ingredients: [
      { id: 1, name: 'Облепиха', quantity: 50, unit: 'г' },
      { id: 2, name: 'Мед', quantity: 30, unit: 'г' },
      { id: 3, name: 'Чай черный', quantity: 10, unit: 'г' },
    ],
  },
  {
    id: 102,
    title: 'Домашний ягодный морс',
    description: 'Освежающий морс из лесных ягод',
    category: 'drinks',
    prep_time_minutes: 15,
    is_favorite: false,
    ingredients: [
      { id: 4, name: 'Ягоды', quantity: 200, unit: 'г' },
      { id: 5, name: 'Сахар', quantity: 50, unit: 'г' },
    ],
  },
  {
    id: 103,
    title: 'Лимонад с мятой',
    description: 'Классический домашний цитрусовый лимонад',
    category: 'drinks',
    prep_time_minutes: 10,
    is_favorite: false,
    ingredients: [
      { id: 6, name: 'Лимон', quantity: 1, unit: 'шт' },
      { id: 7, name: 'Сахар', quantity: 60, unit: 'г' },
      { id: 8, name: 'Мята', quantity: 10, unit: 'г' },
    ],
  },
  {
    id: 104,
    title: 'Какао на молоке',
    description: 'Нежное сливочное какао с шоколадным вкусом',
    category: 'drinks',
    prep_time_minutes: 7,
    is_favorite: false,
    ingredients: [
      { id: 9, name: 'Молоко', quantity: 400, unit: 'мл' },
      { id: 10, name: 'Сахар', quantity: 20, unit: 'г' },
    ],
  },

  // 2. Супы (soup)
  {
    id: 201,
    title: 'Домашний борщ со сметаной',
    description: 'Наваристый традиционный борщ на мясном бульоне',
    category: 'soup',
    prep_time_minutes: 50,
    is_favorite: false,
    ingredients: [
      { id: 11, name: 'Фарш домашний', quantity: 300, unit: 'г' },
      { id: 12, name: 'Картофель', quantity: 300, unit: 'г' },
      { id: 13, name: 'Сметана', quantity: 50, unit: 'г' },
      { id: 14, name: 'Масло сливочное', quantity: 20, unit: 'г' },
    ],
  },
  {
    id: 202,
    title: 'Куриный суп с вермишелью',
    description: 'Легкий прозрачный бульон с нежными макаронами',
    category: 'soup',
    prep_time_minutes: 30,
    is_favorite: false,
    ingredients: [
      { id: 15, name: 'Куриное филе', quantity: 300, unit: 'г' },
      { id: 16, name: 'Макароны твердых сортов', quantity: 100, unit: 'г' },
      { id: 17, name: 'Масло сливочное', quantity: 20, unit: 'г' },
    ],
  },
  {
    id: 203,
    title: 'Сырный крем-суп',
    description: 'Бархатистый сырный суп с сухариками',
    category: 'soup',
    prep_time_minutes: 25,
    is_favorite: false,
    ingredients: [
      { id: 18, name: 'Сыр', quantity: 150, unit: 'г' },
      { id: 19, name: 'Молоко', quantity: 150, unit: 'мл' },
      { id: 20, name: 'Масло сливочное', quantity: 20, unit: 'г' },
    ],
  },

  // 3. Вторые блюда (main)
  {
    id: 1,
    title: 'Паста с говяжьим фаршем',
    description: 'Быстрый сытный ужин за 20 минут',
    category: 'main',
    prep_time_minutes: 20,
    is_favorite: true,
    ingredients: [
      { id: 21, name: 'Макароны твердых сортов', quantity: 300, unit: 'г' },
      { id: 22, name: 'Фарш домашний', quantity: 400, unit: 'г' },
      { id: 23, name: 'Масло сливочное', quantity: 30, unit: 'г' },
    ],
  },
  {
    id: 2,
    title: 'Отварной рис с маслом',
    description: 'Базовый идеальный гарнир',
    category: 'main',
    prep_time_minutes: 15,
    is_favorite: false,
    ingredients: [
      { id: 24, name: 'Рис жасмин', quantity: 200, unit: 'г' },
      { id: 25, name: 'Масло сливочное', quantity: 20, unit: 'г' },
    ],
  },
  {
    id: 301,
    title: 'Домашний плов с мясом',
    description: 'Ароматный рис с фаршем и восточными специями',
    category: 'main',
    prep_time_minutes: 45,
    is_favorite: false,
    ingredients: [
      { id: 26, name: 'Рис жасмин', quantity: 350, unit: 'г' },
      { id: 27, name: 'Фарш домашний', quantity: 350, unit: 'г' },
      { id: 28, name: 'Масло сливочное', quantity: 30, unit: 'г' },
    ],
  },

  // 4. Соусы (sauce)
  {
    id: 401,
    title: 'Сливочно-чесночный соус',
    description: 'Пикантный соус для пасты, мяса и гарниров',
    category: 'sauce',
    prep_time_minutes: 10,
    is_favorite: false,
    ingredients: [
      { id: 29, name: 'Сметана', quantity: 150, unit: 'г' },
      { id: 30, name: 'Чеснок', quantity: 15, unit: 'г' },
      { id: 31, name: 'Масло сливочное', quantity: 20, unit: 'г' },
    ],
  },
  {
    id: 402,
    title: 'Томатный соус для пасты',
    description: 'Пряный домашний соус с базиликом',
    category: 'sauce',
    prep_time_minutes: 12,
    is_favorite: false,
    ingredients: [
      { id: 32, name: 'Томатная паста', quantity: 120, unit: 'г' },
      { id: 33, name: 'Сахар', quantity: 10, unit: 'г' },
      { id: 34, name: 'Масло сливочное', quantity: 15, unit: 'г' },
    ],
  },

  // 5. Десерты (dessert)
  {
    id: 501,
    title: 'Пышные сырники со сметаной',
    description: 'Золотистые творожные сырники с хрустящей корочкой',
    category: 'dessert',
    prep_time_minutes: 20,
    is_favorite: false,
    ingredients: [
      { id: 35, name: 'Творог', quantity: 350, unit: 'г' },
      { id: 36, name: 'Сахар', quantity: 40, unit: 'г' },
      { id: 37, name: 'Масло сливочное', quantity: 25, unit: 'г' },
      { id: 38, name: 'Сметана', quantity: 50, unit: 'г' },
    ],
  },
  {
    id: 502,
    title: 'Классические тонкие блинчики',
    description: 'Традиционные русские блины к чаю',
    category: 'dessert',
    prep_time_minutes: 25,
    is_favorite: false,
    ingredients: [
      { id: 39, name: 'Молоко', quantity: 500, unit: 'мл' },
      { id: 40, name: 'Сахар', quantity: 30, unit: 'г' },
      { id: 41, name: 'Масло сливочное', quantity: 30, unit: 'г' },
    ],
  },
];

const INITIAL_INBOX = [
  { id: 1, raw_text: 'Поменять лампочку в прихожей', source: 'text', status: 'pending', created_at: new Date().toISOString() },
  { id: 2, raw_text: 'Купить фильтры для воды', source: 'voice', status: 'pending', created_at: new Date().toISOString() },
];

export interface QueuedAction {
  id: string;
  type: string;
  endpoint: string;
  method: string;
  body?: any;
  createdAt: number;
}

export const LocalStorage = {
  // 1. Tasks
  async getTasks(timeframe?: string) {
    try {
      const raw = await getItemWithFallback(KEYS.TASKS);
      const isFiltered = timeframe && timeframe !== 'all';
      if (!raw) {
        await AsyncStorage.setItem(KEYS.TASKS, JSON.stringify(INITIAL_TASKS));
        return isFiltered ? INITIAL_TASKS.filter((t) => t.timeframe === timeframe) : INITIAL_TASKS;
      }
      const all = JSON.parse(raw);
      return isFiltered ? all.filter((t: any) => t.timeframe === timeframe) : all;
    } catch {
      return INITIAL_TASKS;
    }
  },

  async setTasks(tasks: any[]) {
    try {
      const seenIds = new Set<any>();
      const seenTitles = new Set<string>();
      const unique = (tasks || []).filter((item: any) => {
        if (!item) return false;
        if (item.id !== undefined && item.id !== null) {
          if (seenIds.has(item.id)) return false;
          seenIds.add(item.id);
        }
        const cleanTitle = (item.title || '').trim().toLowerCase();
        if (cleanTitle) {
          if (seenTitles.has(cleanTitle)) return false;
          seenTitles.add(cleanTitle);
        }
        return true;
      });
      await AsyncStorage.setItem(KEYS.TASKS, JSON.stringify(unique));
    } catch (e) {
      console.warn('LocalStorage.setTasks error:', e);
    }
  },

  // 2. Shopping
  async getShopping(bought?: boolean) {
    try {
      const raw = await getItemWithFallback(KEYS.SHOPPING);
      if (!raw) {
        await AsyncStorage.setItem(KEYS.SHOPPING, JSON.stringify(INITIAL_SHOPPING));
        return bought !== undefined ? INITIAL_SHOPPING.filter((s) => s.is_bought === bought) : INITIAL_SHOPPING;
      }
      const all = JSON.parse(raw);
      return bought !== undefined ? all.filter((s: any) => s.is_bought === bought) : all;
    } catch {
      return INITIAL_SHOPPING;
    }
  },

  async setShopping(items: any[]) {
    try {
      await AsyncStorage.setItem(KEYS.SHOPPING, JSON.stringify(items));
    } catch (e) {
      console.warn('LocalStorage.setShopping error:', e);
    }
  },

  // 3. Inbox
  async getInbox(onlyPending = true) {
    try {
      const raw = await getItemWithFallback(KEYS.INBOX);
      if (!raw) {
        await AsyncStorage.setItem(KEYS.INBOX, JSON.stringify(INITIAL_INBOX));
        return onlyPending
          ? INITIAL_INBOX.filter((i: any) => i.is_processed === false || (i.is_processed === undefined && i.status !== 'converted'))
          : INITIAL_INBOX;
      }
      const all = JSON.parse(raw);
      return onlyPending
        ? all.filter((i: any) => i.is_processed === false || (i.is_processed === undefined && i.status !== 'converted'))
        : all;
    } catch {
      return INITIAL_INBOX;
    }
  },

  async setInbox(items: any[]) {
    try {
      await AsyncStorage.setItem(KEYS.INBOX, JSON.stringify(items));
    } catch (e) {
      console.warn('LocalStorage.setInbox error:', e);
    }
  },

  // 4. Pantry
  async getPantry(category?: string) {
    try {
      const raw = await getItemWithFallback(KEYS.PANTRY);
      let all = raw ? JSON.parse(raw) : INITIAL_PANTRY;
      if (!raw || !Array.isArray(all) || all.length === 0) {
        all = [...INITIAL_PANTRY];
        await AsyncStorage.setItem(KEYS.PANTRY, JSON.stringify(INITIAL_PANTRY));
      }
      return category ? all.filter((p: any) => p.category === category) : all;
    } catch {
      return INITIAL_PANTRY;
    }
  },

  async setPantry(items: any[]) {
    try {
      await AsyncStorage.setItem(KEYS.PANTRY, JSON.stringify(items));
    } catch (e) {
      console.warn('LocalStorage.setPantry error:', e);
    }
  },

  // 5. Recipes
  async getRecipes(params?: { category?: string; canCookOnly?: boolean; favoriteOnly?: boolean; maxMissing?: number } | boolean) {
    try {
      const raw = await getItemWithFallback(KEYS.RECIPES);
      let all = raw ? JSON.parse(raw) : INITIAL_RECIPES;
      if (!raw || !Array.isArray(all) || all.length === 0 || all.length < INITIAL_RECIPES.length) {
        all = [...INITIAL_RECIPES];
        await AsyncStorage.setItem(KEYS.RECIPES, JSON.stringify(INITIAL_RECIPES));
      }

      // Загружаем продукты кладовой для расчета наличия ингредиентов
      const pantry = await this.getPantry();

      // Обогащаем рецепты расчетными данными
      const enriched = all.map((r: any) => {
        const available: string[] = [];
        const missing: string[] = [];
        for (const ing of r.ingredients || []) {
          const ingClean = (ing.name || '').trim().toLowerCase();
          const pMatch = pantry.find((p: any) => {
            const pClean = (p.name || '').trim().toLowerCase();
            return pClean.includes(ingClean) || ingClean.includes(pClean);
          });
          if (pMatch && pMatch.quantity >= (ing.quantity || 0)) {
            available.push(`${ing.name} (${ing.quantity} ${ing.unit})`);
          } else {
            missing.push(`${ing.name} (${ing.quantity} ${ing.unit})`);
          }
        }
        return {
          ...r,
          can_cook: missing.length === 0,
          missing_ingredients_count: missing.length,
          missing_ingredients: missing,
          available_ingredients: available,
        };
      });

      // Фильтрация
      let filtered = enriched;
      if (typeof params === 'boolean') {
        if (params) filtered = filtered.filter((r: any) => r.can_cook);
      } else if (params) {
        if (params.category && params.category !== 'all') {
          filtered = filtered.filter((r: any) => r.category === params.category);
        }
        if (params.canCookOnly) {
          filtered = filtered.filter((r: any) => r.can_cook);
        }
        if (params.favoriteOnly) {
          filtered = filtered.filter((r: any) => !!r.is_favorite);
        }
        if (params.maxMissing !== undefined) {
          filtered = filtered.filter((r: any) => r.missing_ingredients_count <= params.maxMissing!);
        }
      }

      filtered.sort((a: any, b: any) => {
        if (!!b.is_favorite !== !!a.is_favorite) return (b.is_favorite ? 1 : 0) - (a.is_favorite ? 1 : 0);
        if (b.can_cook !== a.can_cook) return (b.can_cook ? 1 : 0) - (a.can_cook ? 1 : 0);
        return a.missing_ingredients_count - b.missing_ingredients_count;
      });

      return filtered;
    } catch {
      return INITIAL_RECIPES;
    }
  },

  async setRecipes(items: any[]) {
    try {
      await AsyncStorage.setItem(KEYS.RECIPES, JSON.stringify(items));
    } catch (e) {
      console.warn('LocalStorage.setRecipes error:', e);
    }
  },

  // Очередь оффлайн синхронизации (Pending Mutations Queue)
  async enqueueAction(action: Omit<QueuedAction, 'id' | 'createdAt'>) {
    try {
      const queue = await this.getQueue();
      const newAction: QueuedAction = {
        ...action,
        id: Math.random().toString(36).substring(2, 9),
        createdAt: Date.now(),
      };
      queue.push(newAction);
      await AsyncStorage.setItem(KEYS.SYNC_QUEUE, JSON.stringify(queue));
      return newAction;
    } catch (e) {
      console.warn('Enqueue action error:', e);
    }
  },

  async getQueue(): Promise<QueuedAction[]> {
    try {
      const raw = await getItemWithFallback(KEYS.SYNC_QUEUE);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  async clearQueue() {
    try {
      await AsyncStorage.removeItem(KEYS.SYNC_QUEUE);
    } catch (e) {
      console.warn('Clear queue error:', e);
    }
  },

  async setQueue(queue: QueuedAction[]) {
    try {
      await AsyncStorage.setItem(KEYS.SYNC_QUEUE, JSON.stringify(queue));
    } catch (e) {
      console.warn('Set queue error:', e);
    }
  },

  // 6. Активная вкладка комбинированного виджета
  async getWidgetTab(widgetName: string = 'default'): Promise<string> {
    try {
      const val = (await AsyncStorage.getItem(`@duda:widget_tab_${widgetName}`))
        || (await AsyncStorage.getItem(`@lifepantry:widget_tab_${widgetName}`));
      return val || 'all';
    } catch {
      return 'all';
    }
  },

  async setWidgetTab(tab: string, widgetName: string = 'default') {
    try {
      await AsyncStorage.setItem(`@duda:widget_tab_${widgetName}`, tab);
    } catch (e) {
      console.warn('LocalStorage.setWidgetTab error:', e);
    }
  },

  // 7. Пользователь и авторизация
  async getToken(): Promise<string | null> {
    try {
      return await getItemWithFallback(KEYS.TOKEN);
    } catch {
      return null;
    }
  },

  async setToken(token: string | null) {
    try {
      if (token) {
        await AsyncStorage.setItem(KEYS.TOKEN, token);
      } else {
        await AsyncStorage.removeItem(KEYS.TOKEN);
      }
    } catch (e) {
      console.warn('LocalStorage.setToken error:', e);
    }
  },

  async getUser(): Promise<any | null> {
    try {
      const raw = await getItemWithFallback(KEYS.USER);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  async setUser(user: any | null) {
    try {
      if (user) {
        await AsyncStorage.setItem(KEYS.USER, JSON.stringify(user));
      } else {
        await AsyncStorage.removeItem(KEYS.USER);
      }
    } catch (e) {
      console.warn('LocalStorage.setUser error:', e);
    }
  },

  async logout() {
    try {
      await AsyncStorage.multiRemove([KEYS.TOKEN, KEYS.USER]);
    } catch (e) {
      console.warn('LocalStorage.logout error:', e);
    }
  },

  async getNotificationSettings(): Promise<NotificationSettings> {
    try {
      const raw = await getItemWithFallback(KEYS.NOTIFICATIONS);
      return raw ? { ...DEFAULT_NOTIFICATION_SETTINGS, ...JSON.parse(raw) } : DEFAULT_NOTIFICATION_SETTINGS;
    } catch {
      return DEFAULT_NOTIFICATION_SETTINGS;
    }
  },

  async setNotificationSettings(settings: NotificationSettings) {
    try {
      await AsyncStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(settings));
    } catch (e) {
      console.warn('LocalStorage.setNotificationSettings error:', e);
    }
  },
};

export interface NotificationSettings {
  pantryEnabled: boolean;
  pantryFrequency: 'daily' | 'weekly' | 'monthly';
  tasksEnabled: boolean;
  tasksTime: string;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  pantryEnabled: true,
  pantryFrequency: 'weekly',
  tasksEnabled: true,
  tasksTime: '09:00',
};

