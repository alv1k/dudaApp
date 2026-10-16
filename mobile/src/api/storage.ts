import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  INBOX: '@lifepantry:inbox',
  TASKS: '@lifepantry:tasks',
  PANTRY: '@lifepantry:pantry',
  SHOPPING: '@lifepantry:shopping',
  RECIPES: '@lifepantry:recipes',
  SYNC_QUEUE: '@lifepantry:sync_queue',
};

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
  {
    id: 1,
    title: 'Паста с говяжьим фаршем',
    description: 'Быстрый сытный ужин за 20 минут',
    prep_time_minutes: 20,
    can_cook: false,
    ingredients: [
      { name: 'Макароны твердых сортов', quantity: 300, unit: 'г' },
      { name: 'Фарш домашний', quantity: 400, unit: 'г' },
      { name: 'Масло сливочное', quantity: 30, unit: 'г' },
    ],
  },
  {
    id: 2,
    title: 'Отварной рис с маслом',
    description: 'Базовый гарнир',
    prep_time_minutes: 15,
    can_cook: true,
    ingredients: [
      { name: 'Рис жасмин', quantity: 200, unit: 'г' },
      { name: 'Масло сливочное', quantity: 20, unit: 'г' },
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
      const raw = await AsyncStorage.getItem(KEYS.TASKS);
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
      await AsyncStorage.setItem(KEYS.TASKS, JSON.stringify(tasks));
    } catch (e) {
      console.warn('LocalStorage.setTasks error:', e);
    }
  },

  // 2. Shopping
  async getShopping(bought?: boolean) {
    try {
      const raw = await AsyncStorage.getItem(KEYS.SHOPPING);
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
      const raw = await AsyncStorage.getItem(KEYS.INBOX);
      if (!raw) {
        await AsyncStorage.setItem(KEYS.INBOX, JSON.stringify(INITIAL_INBOX));
        return onlyPending ? INITIAL_INBOX.filter((i) => i.status === 'pending') : INITIAL_INBOX;
      }
      const all = JSON.parse(raw);
      return onlyPending ? all.filter((i: any) => i.status === 'pending') : all;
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
      const raw = await AsyncStorage.getItem(KEYS.PANTRY);
      if (!raw) {
        await AsyncStorage.setItem(KEYS.PANTRY, JSON.stringify(INITIAL_PANTRY));
        return category ? INITIAL_PANTRY.filter((p) => p.category === category) : INITIAL_PANTRY;
      }
      const all = JSON.parse(raw);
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
  async getRecipes(canCookOnly = false) {
    try {
      const raw = await AsyncStorage.getItem(KEYS.RECIPES);
      if (!raw) {
        await AsyncStorage.setItem(KEYS.RECIPES, JSON.stringify(INITIAL_RECIPES));
        return canCookOnly ? INITIAL_RECIPES.filter((r) => r.can_cook) : INITIAL_RECIPES;
      }
      const all = JSON.parse(raw);
      return canCookOnly ? all.filter((r: any) => r.can_cook) : all;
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
      const raw = await AsyncStorage.getItem(KEYS.SYNC_QUEUE);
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

  // 6. Активная вкладка комбинированного виджета
  async getWidgetTab(widgetName: string = 'default'): Promise<string> {
    try {
      const val = await AsyncStorage.getItem(`@lifepantry:widget_tab_${widgetName}`);
      return val || 'all';
    } catch {
      return 'all';
    }
  },

  async setWidgetTab(tab: string, widgetName: string = 'default') {
    try {
      await AsyncStorage.setItem(`@lifepantry:widget_tab_${widgetName}`, tab);
    } catch (e) {
      console.warn('LocalStorage.setWidgetTab error:', e);
    }
  },
};
