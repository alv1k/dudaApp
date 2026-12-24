import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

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
  { id: 6, title: 'Размер одеяла 136х200', timeframe: 'household', is_completed: false, description: '' },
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

const INITIAL_RECIPES: any[] = [];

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
      let all = raw ? JSON.parse(raw) : [];
      if (!raw || !Array.isArray(all)) {
        all = [];
        await AsyncStorage.setItem(KEYS.RECIPES, JSON.stringify([]));
      }

      // Удаляем устаревшие дефолтные рецепты из локального кэша, если они там были
      const DEFAULT_RECIPE_IDS = new Set([1, 2, 101, 102, 103, 104, 201, 202, 203, 301, 401, 402, 501, 502]);
      const filteredDefaults = all.filter((r: any) => !DEFAULT_RECIPE_IDS.has(r.id));
      if (filteredDefaults.length !== all.length) {
        all = filteredDefaults;
        await AsyncStorage.setItem(KEYS.RECIPES, JSON.stringify(all));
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
      return [];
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

  // 7. Тема оформления приложения и виджетов ('system' | 'dark' | 'light')
  async getThemePreference(): Promise<'system' | 'dark' | 'light'> {
    try {
      const val = (await AsyncStorage.getItem('@duda:app_theme'))
        || (await AsyncStorage.getItem('@duda:widget_theme'))
        || (await AsyncStorage.getItem('@lifepantry:widget_theme'));
      if (val === 'dark' || val === 'light' || val === 'system') {
        return val;
      }
      return 'system';
    } catch {
      return 'system';
    }
  },

  async setThemePreference(theme: 'system' | 'dark' | 'light') {
    try {
      await AsyncStorage.setItem('@duda:app_theme', theme);
      await AsyncStorage.setItem('@duda:widget_theme', theme);
    } catch (e) {
      console.warn('LocalStorage.setThemePreference error:', e);
    }
  },

  // Вычисление эффективной темы виджетов ('dark' | 'light') с учетом системной настройки
  async getWidgetTheme(): Promise<'dark' | 'light'> {
    try {
      const pref = await this.getThemePreference();
      if (pref === 'dark') return 'dark';
      if (pref === 'light') return 'light';
      return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
    } catch {
      return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
    }
  },

  async setWidgetTheme(theme: 'dark' | 'light' | 'system') {
    return this.setThemePreference(theme);
  },

  // 8. Пользователь и авторизация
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

  async resetToGuest() {
    try {
      await AsyncStorage.multiRemove([
        KEYS.TOKEN,
        KEYS.USER,
        KEYS.SYNC_QUEUE,
        '@duda:e2ee_key',
        '@lifepantry:token',
        '@lifepantry:user',
        '@lifepantry:sync_queue',
        '@lifepantry:tasks',
        '@lifepantry:shopping',
        '@lifepantry:pantry',
        '@lifepantry:inbox',
        '@lifepantry:recipes',
        '@lifepantry:notifications',
      ]);
      await AsyncStorage.multiSet([
        [KEYS.TASKS, JSON.stringify(INITIAL_TASKS)],
        [KEYS.SHOPPING, JSON.stringify(INITIAL_SHOPPING)],
        [KEYS.PANTRY, JSON.stringify(INITIAL_PANTRY)],
        [KEYS.INBOX, JSON.stringify(INITIAL_INBOX)],
        [KEYS.RECIPES, JSON.stringify(INITIAL_RECIPES)],
        [KEYS.NOTIFICATIONS, JSON.stringify(DEFAULT_NOTIFICATION_SETTINGS)],
      ]);
    } catch (e) {
      console.warn('LocalStorage.resetToGuest error:', e);
    }
  },

  async expireSession() {
    try {
      await AsyncStorage.multiRemove([
        KEYS.TOKEN,
        KEYS.USER,
        '@duda:e2ee_key',
        '@lifepantry:token',
        '@lifepantry:user',
      ]);
    } catch (e) {
      console.warn('LocalStorage.expireSession error:', e);
    }
  },

  async logout() {
    try {
      await this.resetToGuest();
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

