// API клиент с поддержкой оффлайн-кэша, очереди синхронизации и обновления нативных виджетов
import { LocalStorage, NotificationSettings } from './storage';
import { updateAppWidgets } from './widgetSync';

// Базовые адреса: 10.0.2.2 для эмулятора Android, 127.0.0.1 при adb reverse, или локальный IP
const CANDIDATE_URLS = [
  'http://91.132.161.112:8020/api', // Боевой сервер на VPS
  ...(__DEV__ ? [
    'http://10.0.2.2:8000/api',        // Android эмулятор
    'http://127.0.0.1:8000/api',       // Локальный через adb reverse
    'http://localhost:8000/api',
  ] : []),
];

let workingBaseUrl = CANDIDATE_URLS[0];
let isServerReachable = true;

// Таймаут для сетевого запроса
async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err: any) {
    clearTimeout(id);
    if (err?.name === 'AbortError' || err?.message?.toLowerCase().includes('abort')) {
      throw new Error('Превышено время ожидания ответа от сервера');
    }
    throw err;
  }
}

async function request(endpoint: string, options: RequestInit = {}) {
  const token = await LocalStorage.getToken();
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const isAuthRequest = endpoint.startsWith('/auth');
  const timeout = isAuthRequest ? 10000 : 5000;

  // 1. Сначала пробуем текущий сохраненный рабочий базовый URL
  try {
    const res = await fetchWithTimeout(`${workingBaseUrl}${endpoint}`, {
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...options.headers,
      },
      ...options,
    }, timeout);
    if (res.ok) {
      isServerReachable = true;
      return await res.json();
    }
    const errBody = await res.json().catch(() => null);
    if (errBody && errBody.detail) {
      throw new Error(typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail));
    }
    if (res.status === 404 && isAuthRequest) {
      throw new Error('Сервер обновляется: эндпоинт авторизации временно недоступен');
    }
    throw new Error(`Ошибка сервера (${res.status})`);
  } catch (err: any) {
    // Если это специфическая бизнес-ошибка (например "Неверный пароль" или "Пользователь уже существует"), пробрасываем сразу
    if (err && err.message &&
      !err.message.includes('fetch') &&
      !err.message.includes('Превышено время') &&
      !err.message.includes('Network') &&
      !err.message.includes('Failed') &&
      !err.message.includes('недоступен')) {
      throw err;
    }

    // 2. Пробуем альтернативные URL
    for (const url of CANDIDATE_URLS) {
      if (url === workingBaseUrl) continue;
      try {
        const res = await fetchWithTimeout(`${url}${endpoint}`, {
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
            ...options.headers,
          },
          ...options,
        }, isAuthRequest ? 5000 : 2500);
        if (res.ok) {
          workingBaseUrl = url;
          isServerReachable = true;
          return await res.json();
        }
        const errBody = await res.json().catch(() => null);
        if (errBody && errBody.detail) {
          throw new Error(typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail));
        }
        if (res.status === 404 && isAuthRequest) {
          throw new Error('Сервер обновляется: эндпоинт авторизации временно недоступен');
        }
      } catch (innerErr: any) {
        if (innerErr && innerErr.message &&
          !innerErr.message.includes('fetch') &&
          !innerErr.message.includes('Превышено время') &&
          !innerErr.message.includes('Network') &&
          !innerErr.message.includes('Failed') &&
          !innerErr.message.includes('недоступен')) {
          throw innerErr;
        }
      }
    }
  }

  isServerReachable = false;
  if (isAuthRequest) {
    throw new Error('Не удалось связаться с сервером. Проверьте интернет или статус сервера.');
  }
  throw new Error('Server unreachable, switching to offline cache');
}

// Фоновая отправка очереди изменений
export async function syncOfflineMutations() {
  const queue = await LocalStorage.getQueue();
  if (queue.length === 0) return;

  const remaining = [];
  for (const action of queue) {
    try {
      await request(action.endpoint, {
        method: action.method,
        body: action.body ? JSON.stringify(action.body) : undefined,
      });
    } catch {
      remaining.push(action);
    }
  }

  if (remaining.length === 0) {
    await LocalStorage.clearQueue();
  } else {
    await LocalStorage.setQueue(remaining);
  }
}

// 1. Буфер входящих
export const InboxAPI = {
  getAll: async (onlyPending = true) => {
    try {
      const data = await request(`/inbox?only_pending=${onlyPending}`);
      // Сохраняем локальные несинхронизированные заметки, чтобы они не затирались ответом сервера
      const localItems = await LocalStorage.getInbox(false);
      const offlinePending = (localItems || []).filter(
        (i: any) =>
          typeof i.id === 'number' &&
          i.id > 1000000000000 &&
          !data.some((d: any) => (d.raw_text || '').trim() === (i.raw_text || '').trim())
      );
      const combined = [...offlinePending, ...data];
      await LocalStorage.setInbox(combined);
      return combined;
    } catch {
      return await LocalStorage.getInbox(onlyPending);
    }
  },

  add: async (raw_text: string, source: 'voice' | 'text' = 'text') => {
    const localItems = await LocalStorage.getInbox(false);
    const newItem = {
      id: Date.now(),
      raw_text,
      source,
      status: 'pending',
      is_processed: false,
      created_at: new Date().toISOString(),
    };
    await LocalStorage.setInbox([newItem, ...localItems]);
    updateAppWidgets();

    try {
      const res = await request('/inbox', {
        method: 'POST',
        body: JSON.stringify({ raw_text, source }),
      });
      // Обновляем id временной локальной записи на серверный реальный id
      if (res && res.id) {
        const updatedLocal = await LocalStorage.getInbox(false);
        const mapped = updatedLocal.map((item: any) =>
          item.id === newItem.id ? res : item
        );
        await LocalStorage.setInbox(mapped);
      }
      return res;
    } catch {
      await LocalStorage.enqueueAction({
        type: 'INBOX_ADD',
        endpoint: '/inbox',
        method: 'POST',
        body: { raw_text, source },
      });
      return newItem;
    }
  },

  convert: async (
    id: number,
    data: {
      target_type: string;
      timeframe?: string;
      category?: string;
      quantity?: number;
      unit?: string;
      title?: string;
    }
  ) => {
    const items = await LocalStorage.getInbox(false);
    const target = items.find((i: any) => i.id === id);
    if (target) {
      target.status = 'converted';
      await LocalStorage.setInbox(items);
    }

    // Если конвертируем в задачу или покупки — сразу добавляем локально в хранилище без дублирующего POST-запроса
    if (data.target_type === 'task') {
      const title = data.title || target?.raw_text || 'Новая задача';
      const allTasks = await LocalStorage.getTasks();
      const newTask = {
        id: Date.now(),
        title,
        timeframe: data.timeframe || 'today',
        description: '',
        is_completed: false,
      };
      await LocalStorage.setTasks([newTask, ...allTasks]);
    } else if (data.target_type === 'shopping') {
      const name = data.title || target?.raw_text || 'Новый товар';
      const allShopping = await LocalStorage.getShopping();
      const newItem = {
        id: Date.now(),
        name,
        quantity: data.quantity || 1,
        unit: data.unit || 'шт',
        is_bought: false,
      };
      await LocalStorage.setShopping([newItem, ...allShopping]);
    }

    updateAppWidgets();

    try {
      return await request(`/inbox/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'INBOX_CONVERT',
        endpoint: `/inbox/${id}/convert`,
        method: 'POST',
        body: data,
      });
      return { success: true, offline: true };
    }
  },

  delete: async (id: number) => {
    const items = await LocalStorage.getInbox(false);
    await LocalStorage.setInbox(items.filter((i: any) => i.id !== id));
    updateAppWidgets();

    try {
      return await request(`/inbox/${id}`, { method: 'DELETE' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'INBOX_DELETE',
        endpoint: `/inbox/${id}`,
        method: 'DELETE',
      });
      return { success: true };
    }
  },
};

// 2. Задачи
export const TasksAPI = {
  getAll: async (timeframe?: string) => {
    const isFiltered = timeframe && timeframe !== 'all';
    try {
      const data = await request(`/tasks${isFiltered ? `?timeframe=${timeframe}` : ''}`);
      if (isFiltered) {
        const allLocal = await LocalStorage.getTasks();
        const otherTasks = allLocal.filter((t: any) => t.timeframe !== timeframe);
        await LocalStorage.setTasks([...otherTasks, ...data]);
      } else {
        await LocalStorage.setTasks(data);
      }
      return data;
    } catch {
      return await LocalStorage.getTasks(timeframe);
    }
  },

  create: async (title: string, timeframe = 'today', description?: string) => {
    const all = await LocalStorage.getTasks();
    const newTask = {
      id: Date.now(),
      title,
      timeframe,
      description: description || '',
      is_completed: false,
    };
    await LocalStorage.setTasks([newTask, ...all]);
    updateAppWidgets();

    try {
      const res = await request('/tasks', {
        method: 'POST',
        body: JSON.stringify({ title, timeframe, description }),
      });
      if (res && res.id) {
        const currentLocal = await LocalStorage.getTasks();
        const updated = currentLocal.map((t: any) => (t.id === newTask.id ? res : t));
        await LocalStorage.setTasks(updated);
      }
      return res;
    } catch {
      await LocalStorage.enqueueAction({
        type: 'TASK_CREATE',
        endpoint: '/tasks',
        method: 'POST',
        body: { title, timeframe, description },
      });
      return newTask;
    }
  },

  toggle: async (id: number) => {
    const all = await LocalStorage.getTasks();
    const target = all.find((t: any) => t.id === id);
    if (target) {
      target.is_completed = !target.is_completed;
      await LocalStorage.setTasks([...all]);
    }
    updateAppWidgets();

    try {
      return await request(`/tasks/${id}/toggle`, { method: 'POST' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'TASK_TOGGLE',
        endpoint: `/tasks/${id}/toggle`,
        method: 'POST',
      });
      return target;
    }
  },

  delete: async (id: number) => {
    const all = await LocalStorage.getTasks();
    await LocalStorage.setTasks(all.filter((t: any) => t.id !== id));
    updateAppWidgets();

    try {
      return await request(`/tasks/${id}`, { method: 'DELETE' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'TASK_DELETE',
        endpoint: `/tasks/${id}`,
        method: 'DELETE',
      });
      return { success: true };
    }
  },
};

// 3. Кладовая
export const PantryAPI = {
  getAll: async (category?: string) => {
    try {
      const data = await request(`/pantry${category ? `?category=${category}` : ''}`);
      if (Array.isArray(data) && data.length > 0) {
        await LocalStorage.setPantry(data);
        return data;
      }
      return await LocalStorage.getPantry(category);
    } catch {
      return await LocalStorage.getPantry(category);
    }
  },

  create: async (item: {
    name: string;
    category?: string;
    quantity?: number | null;
    unit: string;
    min_threshold?: number;
  }) => {
    const payload = {
      category: 'Бакалея',
      ...item,
    };
    const all = await LocalStorage.getPantry();
    const newItem = {
      id: Date.now(),
      ...payload,
      quantity: payload.quantity !== undefined ? payload.quantity : null,
      is_low: false,
    };
    await LocalStorage.setPantry([...all, newItem]);

    try {
      return await request('/pantry', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'PANTRY_CREATE',
        endpoint: '/pantry',
        method: 'POST',
        body: payload,
      });
      return newItem;
    }
  },

  adjust: async (id: number, delta: number) => {
    const all = await LocalStorage.getPantry();
    const item = all.find((p: any) => p.id === id);
    if (item) {
      const current = (item.quantity !== null && item.quantity !== undefined) ? item.quantity : 0;
      item.quantity = Math.max(0, Math.round((current + delta) * 10) / 10);
      item.is_low = item.quantity > 0 && item.quantity <= (item.min_threshold || 1.0);
      await LocalStorage.setPantry([...all]);
    }

    try {
      return await request(`/pantry/${id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ delta }),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'PANTRY_ADJUST',
        endpoint: `/pantry/${id}/adjust`,
        method: 'POST',
        body: { delta },
      });
      return item;
    }
  },

  delete: async (id: number) => {
    const all = await LocalStorage.getPantry();
    await LocalStorage.setPantry(all.filter((p: any) => p.id !== id));

    try {
      return await request(`/pantry/${id}`, { method: 'DELETE' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'PANTRY_DELETE',
        endpoint: `/pantry/${id}`,
        method: 'DELETE',
      });
      return { success: true };
    }
  },

  getAIChefAdvice: async (currentPantry?: any[]) => {
    // 1. Собираем актуальный список продуктов
    let pantry = currentPantry;
    if (!pantry || pantry.length === 0) {
      pantry = await LocalStorage.getPantry();
    }

    const cleanedItems = (pantry || []).filter((p: any) => p && (p.quantity === null || p.quantity === undefined || p.quantity > 0));

    // 2. Пробуем отправить на сервер (передаем продукты в payload, чтобы работало и для гостей)
    try {
      const data = await request('/pantry/ai-suggest', {
        method: 'POST',
        body: JSON.stringify({
          items: cleanedItems.map((p: any) => ({
            name: p.name,
            category: p.category || 'Бакалея',
            quantity: p.quantity !== undefined ? p.quantity : null,
            unit: p.unit || 'шт',
          })),
        }),
      });
      if (data && Array.isArray(data.ideas) && data.ideas.length > 0) {
        return data;
      }
    } catch (err) {
      console.warn('Backend AI suggest error, falling back to smart local chef:', err);
    }

    // 3. Умный локальный шеф-повар прямо на устройстве (работает всегда!)
    const names = cleanedItems.map((p: any) => p.name);
    const namesStr = names.join(' ').toLowerCase();

    // Если в кладовой пока нет продуктов
    if (cleanedItems.length === 0) {
      return {
        chef_greeting: 'В вашей кладовой пока пусто! 🥫 Добавьте несколько продуктов (например, макароны, сыр, курицу или яйца), и я сразу предложу вкусные блюда.',
        ideas: [
          {
            id: 'starter-1',
            title: 'Паста Карбонара по-домашнему',
            description: 'Быстрая классика, для которой нужно минимум продуктов',
            prep_time_minutes: 20,
            category: 'main',
            instructions:
              '1. Отварите спагетти в подсоленной воде.\n2. Обжарьте бекон или ветчину на среднем огне.\n3. Смешайте яйцо с тертым сыром и соедините с горячей пастой.',
            used_pantry_ingredients: [],
            missing_ingredients: ['Спагетти', 'Яйца', 'Сыр', 'Бекон'],
          },
          {
            id: 'starter-2',
            title: 'Нежный сырный омлет с зеленью',
            description: 'Идеальный белковый завтрак за 10 минут',
            prep_time_minutes: 10,
            category: 'dessert',
            instructions:
              '1. Взбейте яйца с молоком и щепоткой соли.\n2. Вылейте на сковороду со сливочным маслом, посыпьте сыром.\n3. Сложите пополам и подавайте горячим.',
            used_pantry_ingredients: [],
            missing_ingredients: ['Яйца', 'Молоко', 'Сыр', 'Сливочное масло'],
          },
          {
            id: 'starter-3',
            title: 'Свежий греческий салат',
            description: 'Легкий и сочный витаминный салат к любому столу',
            prep_time_minutes: 10,
            category: 'soup',
            instructions:
              '1. Нарежьте овощи крупными кубиками.\n2. Добавьте фету или брынзу и оливки.\n3. Заправьте оливковым маслом и орегано.',
            used_pantry_ingredients: [],
            missing_ingredients: ['Огурцы', 'Помидоры', 'Сыр Фета', 'Маслины'],
          },
        ],
        general_shopping_tip: 'Совет: нажмите «🛒 В покупки» на любой карточке, чтобы добавить недостающие продукты в список покупок!',
        is_fallback: true,
      };
    }

    const ideas = [];

    const hasMeat = ['фарш', 'мясо', 'говяд', 'свинин', 'куриц', 'филе', 'сосиск', 'колбас', 'индейк'].some((w) => namesStr.includes(w));
    const hasPotato = ['картоф'].some((w) => namesStr.includes(w));
    const hasPasta = ['макарон', 'паста', 'спагетт'].some((w) => namesStr.includes(w));
    const hasRice = ['рис'].some((w) => namesStr.includes(w));
    const hasBuckwheat = ['гречк'].some((w) => namesStr.includes(w));

    if (hasMeat || hasPotato || hasPasta || hasRice || hasBuckwheat) {
      const used = names.filter((n: string) =>
        ['фарш', 'мясо', 'рис', 'гречк', 'макарон', 'паста', 'картоф', 'куриц', 'индейк'].some((w) => n.toLowerCase().includes(w))
      );

      let mainTitle = 'Домашнее жаркое с сытным гарниром';
      let mainDesc = 'Сытное, ароматное горячее блюдо из мясной основы и гарнира';
      let mainInstructions = '1. Нарежьте мясо и гарнир порционными кусочками.\n2. Обжарьте мясо до золотистой корочки, затем добавьте гарнир.\n3. Добавьте специи, немного воды и тушите до мягкости 25 минут.';

      if (hasMeat && hasPotato) {
        mainTitle = 'Жареный картофель с мясом по-домашнему';
        mainDesc = 'Румяный картофель с сочным мясом, лучком и чесноком';
        mainInstructions = '1. Нарежьте мясо кусочками и обжарьте на сковороде 10 минут.\n2. Добавьте нарезанный брусочками картофель и готовьте на среднем огне до румяной корочки.\n3. Посолите, поперчите, посыпьте зеленью и подавайте горячим.';
      } else if (hasMeat && hasPasta) {
        mainTitle = 'Сытная паста с сочным мясным соусом';
        mainDesc = 'Классические макароны с аппетитной мясной заправкой';
        mainInstructions = '1. Отварите макароны в подсоленной воде аль-денте.\n2. На сковороде обжарьте мясо/фарш с луком и чесноком.\n3. Смешайте горячую пасту с соусом, добавьте сливочное масло.';
      } else if (hasMeat && hasRice) {
        mainTitle = 'Домашний плов с мясом и пряностями';
        mainDesc = 'Рассыпчатый ароматный рис с нежным мясом';
        mainInstructions = '1. Обжарьте мясо с луком и морковью до золотистого цвета.\n2. Промойте рис, засыпьте сверху, залейте кипятком на 1.5 см выше уровня риса.\n3. Томите под крышкой на медленном огне 20 минут.';
      } else if (hasPotato) {
        mainTitle = 'Хрустящий картофель по-деревенски со специями';
        mainDesc = 'Ароматные дольки картофеля с золотистой хрустящей корочкой';
        mainInstructions = '1. Картофель тщательно вымойте и нарежьте дольками.\n2. Перемешайте с растительным или сливочным маслом, солью, паприкой и чесноком.\n3. Запекайте в духовке при 200°C 30 минут или обжарьте на сковороде под крышкой до мягкости.';
      } else if (hasPasta) {
        mainTitle = 'Паста с чесночным маслом и сыром';
        mainDesc = 'Быстрое и сытное итальянское блюдо';
        mainInstructions = '1. Отварите пасту в подсоленной воде.\n2. На сковороде прогрейте масло с измельченным чесноком.\n3. Соедините с горячими макаронами и посыпьте сыром.';
      } else if (hasRice) {
        mainTitle = 'Ароматный рис с овощами и травами';
        mainDesc = 'Легкий и сытный рассыпчатый гарнир';
        mainInstructions = '1. Промойте рис и отварите до готовности в пропорции 1:2.\n2. На сковороде припустите овощи или чеснок на масле.\n3. Соедините рис с заправкой, приправьте пряностями.';
      } else if (hasBuckwheat) {
        mainTitle = 'Гречневая каша по-купечески';
        mainDesc = 'Традиционная рассыпчатая гречка со сливочным маслом';
        mainInstructions = '1. Промойте гречку и залейте водой 1:2.\n2. Доведите до кипения, убавьте огонь и варите 15 минут под крышкой.\n3. Вмешайте кусочек сливочного масла и дайте настояться.';
      } else if (hasMeat) {
        mainTitle = 'Сочное мясное рагу в пряных травах';
        mainDesc = 'Нежное мясо, тушеное в собственном соку';
        mainInstructions = '1. Нарежьте мясо кусочками, быстро обжарьте на сильном огне.\n2. Убавьте огонь, добавьте специи и немного воды.\n3. Тушите под крышкой 30-40 минут до тающей нежности.';
      }

      ideas.push({
        id: 'smart-1',
        title: mainTitle,
        description: mainDesc,
        prep_time_minutes: 30,
        category: 'main',
        instructions: mainInstructions,
        used_pantry_ingredients: used.length > 0 ? used.slice(0, 3) : names.slice(0, 2),
        missing_ingredients: ['Свежая зелень', 'Сливочное масло'],
      });
    }

    const hasDairy = ['молок', 'творог', 'сыр', 'яйц', 'масло', 'сметан', 'йогурт'].some((w) => namesStr.includes(w));
    if (hasDairy) {
      const used = names.filter((n: string) =>
        ['молок', 'творог', 'сыр', 'яйц', 'масло', 'сметан', 'йогурт'].some((w) => n.toLowerCase().includes(w))
      );
      ideas.push({
        id: 'smart-2',
        title: 'Нежный омлет от Шефа с сыром',
        description: 'Быстрое и воздушное белковое блюдо для идеального завтрака',
        prep_time_minutes: 15,
        category: 'dessert',
        instructions:
          '1. Соедините продукты в миске и слегка взбейте вилкой.\n2. Разогрейте сковороду со сливочным маслом.\n3. Обжарьте с двух сторон до золотистой корочки.',
        used_pantry_ingredients: used.length > 0 ? used.slice(0, 3) : names.slice(0, 2),
        missing_ingredients: ['Свежая зелень'],
      });
    }

    const hasVeggies = ['помидор', 'томат', 'огур', 'перец', 'капуст', 'морков', 'лук', 'чеснок', 'зелен'].some((w) => namesStr.includes(w));
    if (hasVeggies) {
      const used = names.filter((n: string) =>
        ['помидор', 'томат', 'огур', 'перец', 'капуст', 'морков', 'лук', 'чеснок', 'зелен'].some((w) => n.toLowerCase().includes(w))
      );
      ideas.push({
        id: 'smart-veggie',
        title: 'Ароматное овощное соте',
        description: 'Сочное и полезное блюдо с богатым вкусом',
        prep_time_minutes: 20,
        category: 'main',
        instructions:
          '1. Нарежьте овощи соломкой или кубиками.\n2. Быстро обжарьте на сильном огне с капелькой масла.\n3. Посолите, добавьте чеснок и подавайте горячим.',
        used_pantry_ingredients: used.length > 0 ? used.slice(0, 3) : names.slice(0, 2),
        missing_ingredients: ['Оливковое масло', 'Прованские травы'],
      });
    }

    const primeIng = names[0] || 'продуктов';
    ideas.push({
      id: 'smart-3',
      title: `Ароматное блюдо из ${primeIng.toLowerCase()} со специями`,
      description: `Аппетитное домашнее блюдо на основе ${primeIng.toLowerCase()} из вашей кладовой`,
      prep_time_minutes: 20,
      category: 'main',
      instructions:
        `1. Подготовьте ${primeIng.toLowerCase()}: очистите или нарежьте порционными кусочками.\n2. Разогрейте сковороду с маслом и обжарьте до золотистой корочки.\n3. Приправьте любимыми специями, солью и подавайте горячим к столу!`,
      used_pantry_ingredients: names.slice(0, 3),
      missing_ingredients: ['Пряные травы', 'Сливочное масло'],
    });

    return {
      chef_greeting: `Привет! Я изучил ваши запасы (${names.length} прод.). Вот что можно вкусно приготовить:`,
      ideas,
      general_shopping_tip: 'Совет: для расширения рецептов добавьте в кладовую овощи или свежие специи!',
      is_fallback: true,
    };
  },
};

// 4. Список покупок
export const ShoppingAPI = {
  getAll: async (bought?: boolean) => {
    try {
      const data = await request(`/shopping${bought !== undefined ? `?bought=${bought}` : ''}`);
      if (bought === undefined) {
        await LocalStorage.setShopping(data);
      }
      return data;
    } catch {
      return await LocalStorage.getShopping(bought);
    }
  },

  create: async (name: string, quantity = 1, unit = 'шт', category = 'Разное') => {
    const all = await LocalStorage.getShopping();
    const newItem = {
      id: Date.now(),
      name,
      quantity,
      unit,
      category,
      is_bought: false,
      from_pantry: false,
    };
    await LocalStorage.setShopping([...all, newItem]);
    updateAppWidgets();

    try {
      return await request('/shopping', {
        method: 'POST',
        body: JSON.stringify({ name, quantity, unit, category }),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'SHOPPING_CREATE',
        endpoint: '/shopping',
        method: 'POST',
        body: { name, quantity, unit, category },
      });
      return newItem;
    }
  },

  toggle: async (id: number) => {
    const all = await LocalStorage.getShopping();
    const item = all.find((s: any) => s.id === id);
    if (item) {
      item.is_bought = !item.is_bought;
      await LocalStorage.setShopping([...all]);
    }
    updateAppWidgets();

    try {
      return await request(`/shopping/${id}/toggle`, { method: 'POST' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'SHOPPING_TOGGLE',
        endpoint: `/shopping/${id}/toggle`,
        method: 'POST',
      });
      return item;
    }
  },

  delete: async (id: number) => {
    const all = await LocalStorage.getShopping();
    await LocalStorage.setShopping(all.filter((s: any) => s.id !== id));
    updateAppWidgets();

    try {
      return await request(`/shopping/${id}`, { method: 'DELETE' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'SHOPPING_DELETE',
        endpoint: `/shopping/${id}`,
        method: 'DELETE',
      });
      return { success: true };
    }
  },

  clearBought: async () => {
    const all = await LocalStorage.getShopping();
    await LocalStorage.setShopping(all.filter((s: any) => !s.is_bought));
    updateAppWidgets();

    try {
      return await request('/shopping/clear-bought', { method: 'POST' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'SHOPPING_CLEAR_BOUGHT',
        endpoint: '/shopping/clear-bought',
        method: 'POST',
      });
      return { success: true };
    }
  },
};

// 5. Рецепты
export const RecipesAPI = {
  getAll: async (params?: { category?: string; canCookOnly?: boolean; favoriteOnly?: boolean; maxMissing?: number }) => {
    const queryParts = [];
    if (params?.category && params.category !== 'all') queryParts.push(`category=${params.category}`);
    if (params?.canCookOnly) queryParts.push(`can_cook_only=true`);
    if (params?.favoriteOnly) queryParts.push(`favorite_only=true`);
    if (params?.maxMissing !== undefined) queryParts.push(`max_missing=${params.maxMissing}`);
    const qs = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';

    try {
      const data = await request(`/recipes${qs}`);
      if (Array.isArray(data) && data.length > 0) {
        if (!qs) {
          await LocalStorage.setRecipes(data);
        }
        return data;
      }
      return await LocalStorage.getRecipes(params);
    } catch {
      return await LocalStorage.getRecipes(params);
    }
  },

  toggleFavorite: async (id: number) => {
    const all = await LocalStorage.getRecipes();
    const target = all.find((r: any) => r.id === id);
    if (target) {
      target.is_favorite = !target.is_favorite;
      await LocalStorage.setRecipes([...all]);
    }

    try {
      return await request(`/recipes/${id}/toggle-favorite`, { method: 'POST' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'RECIPE_TOGGLE_FAVORITE',
        endpoint: `/recipes/${id}/toggle-favorite`,
        method: 'POST',
      });
      return target;
    }
  },

  syncOnlineCatalog: async () => {
    try {
      await request('/recipes/seed-catalog', { method: 'POST' });
      const data = await request('/recipes');
      await LocalStorage.setRecipes(data);
      return data;
    } catch {
      return await LocalStorage.getRecipes();
    }
  },

  create: async (recipe: {
    title: string;
    description?: string;
    category?: string;
    prep_time_minutes?: number;
    ingredients: Array<{ name: string; quantity: number; unit: string }>;
  }) => {
    const all = await LocalStorage.getRecipes();
    const newRecipe = { id: Date.now(), ...recipe, can_cook: true };
    await LocalStorage.setRecipes([...all, newRecipe]);

    try {
      console.log('reciept sending to backend')
      return await request('/recipes', {
        method: 'POST',
        body: JSON.stringify(recipe),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'RECIPE_CREATE',
        endpoint: '/recipes',
        method: 'POST',
        body: recipe,
      });
      console.log('reciept sent to localstorage')
      return newRecipe;
    }
  },

  cook: async (id: number) => {
    try {
      return await request(`/recipes/${id}/cook`, { method: 'POST' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'RECIPE_COOK',
        endpoint: `/recipes/${id}/cook`,
        method: 'POST',
      });
      return { success: true };
    }
  },

  delete: async (id: number) => {
    const all = await LocalStorage.getRecipes();
    await LocalStorage.setRecipes(all.filter((r: any) => r.id !== id));

    try {
      return await request(`/recipes/${id}`, { method: 'DELETE' });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'RECIPE_DELETE',
        endpoint: `/recipes/${id}`,
        method: 'DELETE',
      });
      return { success: true };
    }
  },
};

// 6. Аутентификация и синхронизация
export const AuthAPI = {
  register: async (username: string, password: string) => {
    const data = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (data?.access_token) {
      await LocalStorage.setToken(data.access_token);
      await LocalStorage.setUser(data.user);
    }
    return data;
  },

  login: async (username: string, password: string) => {
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (data?.access_token) {
      await LocalStorage.setToken(data.access_token);
      await LocalStorage.setUser(data.user);
    }
    return data;
  },

  getMe: async () => {
    try {
      const user = await request('/auth/me');
      if (user) {
        await LocalStorage.setUser(user);
      }
      return user;
    } catch (e: any) {
      if (
        e?.message?.includes('401') ||
        e?.message?.includes('авторизац') ||
        e?.message?.includes('токен') ||
        e?.message?.includes('Пользователь не найден')
      ) {
        await LocalStorage.logout();
        return null;
      }
      return await LocalStorage.getUser();
    }
  },

  logout: async () => {
    await LocalStorage.logout();
  },

  syncGuestData: async () => {
    const token = await LocalStorage.getToken();
    if (!token) return null;

    const inbox = await LocalStorage.getInbox(false);
    const tasks = await LocalStorage.getTasks();
    const pantry = await LocalStorage.getPantry();
    const shopping = await LocalStorage.getShopping();
    const recipes = await LocalStorage.getRecipes();
    const favoriteRecipeIds = (recipes || [])
      .filter((r: any) => r.is_favorite)
      .map((r: any) => r.id);

    try {
      const result = await request('/auth/sync', {
        method: 'POST',
        body: JSON.stringify({
          inbox_items: (inbox || []).map((i: any) => ({
            raw_text: i.raw_text,
            source: i.source || 'text',
          })),
          tasks: (tasks || []).map((t: any) => ({
            title: t.title,
            description: t.description,
            timeframe: t.timeframe || 'today',
            is_completed: !!t.is_completed,
            category: t.category,
          })),
          pantry_items: (pantry || []).map((p: any) => ({
            name: p.name,
            category: p.category,
            quantity: p.quantity,
            unit: p.unit,
            min_threshold: p.min_threshold,
          })),
          shopping_items: (shopping || []).map((s: any) => ({
            name: s.name,
            quantity: s.quantity,
            unit: s.unit,
            is_bought: !!s.is_bought,
            category: s.category || 'Разное',
            from_pantry: !!s.from_pantry,
          })),
          favorite_recipe_ids: favoriteRecipeIds,
        }),
      });
      return result;
    } catch (e) {
      console.warn('Sync guest data error:', e);
      return null;
    }
  },
};

// 7. Настройки профиля и уведомлений
export const SettingsAPI = {
  get: async (): Promise<NotificationSettings> => {
    try {
      const data = await request('/auth/settings');
      const settings: NotificationSettings = {
        pantryEnabled: data.pantry_enabled ?? true,
        pantryFrequency: (data.pantry_frequency as any) || 'weekly',
        tasksEnabled: data.tasks_enabled ?? true,
        tasksTime: data.tasks_time || '09:00',
      };
      await LocalStorage.setNotificationSettings(settings);
      return settings;
    } catch {
      return await LocalStorage.getNotificationSettings();
    }
  },

  update: async (settings: NotificationSettings): Promise<NotificationSettings> => {
    await LocalStorage.setNotificationSettings(settings);
    try {
      await request('/auth/settings', {
        method: 'POST',
        body: JSON.stringify({
          pantry_enabled: settings.pantryEnabled,
          pantry_frequency: settings.pantryFrequency,
          tasks_enabled: settings.tasksEnabled,
          tasks_time: settings.tasksTime,
        }),
      });
      return settings;
    } catch {
      return settings;
    }
  },
};

export function getServerStatus() {
  return isServerReachable;
}

export function getBaseUrl(): string {
  return workingBaseUrl;
}

// 8. WebSocket для мгновенной real-time доставки событий буфера (In-Memory Queue)
export { connectInboxWebSocket, subscribeToInboxEvents } from './inboxSocket';
