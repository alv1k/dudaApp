// API клиент с поддержкой оффлайн-кэша, очереди синхронизации и обновления нативных виджетов
import { LocalStorage, NotificationSettings } from './storage';
import { updateAppWidgets } from './widgetSync';
import { disconnectInboxWebSocket, connectInboxWebSocket } from './inboxSocket';
import { E2EEService } from '../utils/e2ee';
import { registerSessionExpiredCleanup, notifySessionExpired, resetSessionExpired } from './sessionEvents';

export class SessionExpiredError extends Error {
  constructor(message = 'Сессия завершена, авторизуйтесь заново') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

registerSessionExpiredCleanup(async () => {
  await E2EEService.clearKey();
  await LocalStorage.expireSession();
  disconnectInboxWebSocket();
  updateAppWidgets();
});

// Обфускация боевого эндпоинта для защиты от статического анализа строк при декомпиляции APK
const _d = (s: string) => s.split('').map((c) => String.fromCharCode(c.charCodeAt(0) ^ 42)).join('');
const PROD_API_ENDPOINT = _d('B^^ZY\u0010\u0005\u0005N_NK\u0007^KYAY\u0004^CCDYOX\\CIO\u0004EDFCDO\u0005KZC');

// Базовые адреса: защищенный HTTPS домен (обфусцирован) и локальные эмуляторы для разработки
const CANDIDATE_URLS = [
  PROD_API_ENDPOINT,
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
  const isAuthRequest = endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register');

  // Гостевой режим: данные хранятся строго локально в AsyncStorage, запросы к защищенному бэкенду без токена не отправляются
  if (!token && !isAuthRequest) {
    throw new Error('Guest mode: offline storage only');
  }

  const isAiRequest = endpoint.includes('/ai-') || endpoint.includes('/ai');
  const timeout = isAiRequest ? 30000 : (endpoint.startsWith('/auth') ? 10000 : 5000);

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
    if (res.status === 401 && !isAuthRequest && token) {
      await notifySessionExpired();
      throw new SessionExpiredError();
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
    if (err instanceof SessionExpiredError) {
      throw err;
    }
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
        }, isAiRequest ? 30000 : (isAuthRequest ? 5000 : 2500));
        if (res.ok) {
          workingBaseUrl = url;
          isServerReachable = true;
          return await res.json();
        }
        if (res.status === 401 && !isAuthRequest && token) {
          await notifySessionExpired();
          throw new SessionExpiredError();
        }
        const errBody = await res.json().catch(() => null);
        if (errBody && errBody.detail) {
          throw new Error(typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail));
        }
        if (res.status === 404 && isAuthRequest) {
          throw new Error('Сервер обновляется: эндпоинт авторизации временно недоступен');
        }
      } catch (innerErr: any) {
        if (innerErr instanceof SessionExpiredError) {
          throw innerErr;
        }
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
  const token = await LocalStorage.getToken();
  if (!token) return; // Гости работают в оффлайн-хранилище, мутации не реплеятся до входа в аккаунт

  const queue = await LocalStorage.getQueue();
  if (queue.length === 0) return;

  const remaining = [];
  for (let i = 0; i < queue.length; i++) {
    const action = queue[i];
    try {
      await request(action.endpoint, {
        method: action.method,
        body: action.body ? JSON.stringify(action.body) : undefined,
      });
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        remaining.push(...queue.slice(i));
        await LocalStorage.setQueue(remaining);
        return;
      }
      remaining.push(action);
    }
  }

  if (remaining.length === 0) {
    await LocalStorage.clearQueue();
  } else {
    await LocalStorage.setQueue(remaining);
  }
  updateAppWidgets();
}

// 1. Буфер входящих
export const InboxAPI = {
  getAll: async (onlyPending = true) => {
    try {
      const data = await request(`/inbox?only_pending=${onlyPending}`);
      const rawServerData = Array.isArray(data) ? data : [];
      const safeData = await Promise.all(
        rawServerData.map(async (item: any) => ({
          ...item,
          raw_text: await E2EEService.decrypt(item.raw_text),
        }))
      );
      // Сохраняем локальные несинхронизированные заметки, исключая уже обработанные/удаленные
      const localItems = await LocalStorage.getInbox(false);
      const offlinePending = (localItems || []).filter(
        (i: any) =>
          typeof i.id === 'number' &&
          i.id > 1000000000000 &&
          !i.is_processed &&
          i.status !== 'converted' &&
          i.status !== 'deleted' &&
          !safeData.some((d: any) => (d.raw_text || '').trim() === (i.raw_text || '').trim())
      );

      const markedOffline = offlinePending.map((i: any) => ({ ...i, is_offline: true }));
      const markedServer = safeData.map((i: any) => ({ ...i, is_offline: false }));

      // Дедупликация по ID и тексту
      const seenIds = new Set<any>();
      const seenTexts = new Set<string>();
      const combined = [...markedOffline, ...markedServer].filter((item: any) => {
        if (!item) return false;
        if (onlyPending && (item.is_processed || item.status === 'converted' || item.status === 'deleted')) {
          return false;
        }
        if (item.id && seenIds.has(item.id)) return false;
        seenIds.add(item.id);
        const textKey = (item.raw_text || '').trim().toLowerCase();
        if (textKey && seenTexts.has(textKey)) return false;
        if (textKey) seenTexts.add(textKey);
        return true;
      });

      // Корректная сортировка по дате (свежие всегда сверху)
      combined.sort((a: any, b: any) => {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : (typeof a.id === 'number' ? a.id : 0);
        const timeB = b.created_at ? new Date(b.created_at).getTime() : (typeof b.id === 'number' ? b.id : 0);
        return timeB - timeA;
      });

      await LocalStorage.setInbox(combined);
      updateAppWidgets();
      return combined;
    } catch {
      const cached = await LocalStorage.getInbox(onlyPending);
      return (cached || []).map((i: any) => ({
        ...i,
        is_offline: (typeof i.id === 'number' && i.id > 1000000000000) || i.is_offline === true,
      }));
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
      is_offline: true,
      created_at: new Date().toISOString(),
    };
    await LocalStorage.setInbox([newItem, ...localItems]);
    updateAppWidgets();

    const encryptedText = await E2EEService.encrypt(raw_text);

    try {
      const res = await request('/inbox', {
        method: 'POST',
        body: JSON.stringify({ raw_text: encryptedText, source }),
      });
      // Обновляем id временной локальной записи на серверный реальный id и сохраняем открытый текст
      if (res && res.id) {
        const updatedLocal = await LocalStorage.getInbox(false);
        const mapped = updatedLocal.map((item: any) =>
          item.id === newItem.id ? { ...res, raw_text, is_offline: false } : item
        );
        await LocalStorage.setInbox(mapped);
      }
      return res ? { ...res, raw_text, is_offline: false } : newItem;
    } catch {
      await LocalStorage.enqueueAction({
        type: 'INBOX_ADD',
        endpoint: '/inbox',
        method: 'POST',
        body: { raw_text: encryptedText, source },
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

    const payloadToSend: any = { ...data };
    if (data.target_type === 'task' && data.title) {
      payloadToSend.title = await E2EEService.encrypt(data.title);
    }

    try {
      return await request(`/inbox/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify(payloadToSend),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'INBOX_CONVERT',
        endpoint: `/inbox/${id}/convert`,
        method: 'POST',
        body: payloadToSend,
      });
      return { success: true, offline: true };
    }
  },

  update: async (id: number, raw_text: string) => {
    const cleanText = raw_text.trim();
    const items = await LocalStorage.getInbox(false);
    const updated = items.map((item: any) =>
      item.id === id ? { ...item, raw_text: cleanText } : item
    );
    await LocalStorage.setInbox(updated);
    updateAppWidgets();

    const encText = await E2EEService.encrypt(cleanText);
    try {
      const res = await request(`/inbox/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ raw_text: encText }),
      });
      return res ? { ...res, raw_text: cleanText, is_offline: false } : { id, raw_text: cleanText };
    } catch {
      await LocalStorage.enqueueAction({
        type: 'INBOX_UPDATE',
        endpoint: `/inbox/${id}`,
        method: 'PATCH',
        body: { raw_text: encText },
      });
      return { id, raw_text: cleanText, is_offline: true };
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
      const rawData = Array.isArray(data) ? data : [];
      const safeData = await Promise.all(
        rawData.map(async (t: any) => ({
          ...t,
          title: await E2EEService.decrypt(t.title),
          description: t.description ? await E2EEService.decrypt(t.description) : t.description,
        }))
      );
      if (isFiltered) {
        const allLocal = await LocalStorage.getTasks();
        const otherTasks = allLocal.filter((t: any) => t.timeframe !== timeframe);
        await LocalStorage.setTasks([...otherTasks, ...safeData]);
      } else {
        await LocalStorage.setTasks(safeData);
      }
      updateAppWidgets();
      return safeData;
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

    const encTitle = await E2EEService.encrypt(title);
    const encDesc = description ? await E2EEService.encrypt(description) : description;

    try {
      const res = await request('/tasks', {
        method: 'POST',
        body: JSON.stringify({ title: encTitle, timeframe, description: encDesc }),
      });
      if (res && res.id) {
        const currentLocal = await LocalStorage.getTasks();
        const updated = currentLocal.map((t: any) =>
          t.id === newTask.id ? { ...res, title, description: description || '' } : t
        );
        await LocalStorage.setTasks(updated);
      }
      return res;
    } catch {
      await LocalStorage.enqueueAction({
        type: 'TASK_CREATE',
        endpoint: '/tasks',
        method: 'POST',
        body: { title: encTitle, timeframe, description: encDesc },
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

  confirmCompletion: async (taskIds: number[], action: 'complete' | 'dismiss' = 'complete') => {
    // 1. Оптимистично обновляем локальное хранилище
    const all = await LocalStorage.getTasks();
    const updated = all.map((t: any) => {
      if (taskIds.includes(t.id)) {
        return {
          ...t,
          completion_candidate: false,
          is_completed: action === 'complete' ? true : t.is_completed,
          done: action === 'complete' ? true : t.done,
        };
      }
      return t;
    });
    await LocalStorage.setTasks(updated);
    updateAppWidgets();

    // 2. Отправляем подтверждение на сервер
    try {
      return await request('/tasks/confirm-completion', {
        method: 'POST',
        body: JSON.stringify({ task_ids: taskIds, action }),
      });
    } catch {
      await LocalStorage.enqueueAction({
        type: 'TASKS_CONFIRM_COMPLETION',
        endpoint: '/tasks/confirm-completion',
        method: 'POST',
        body: { task_ids: taskIds, action },
      });
      return { status: 'offline_saved' };
    }
  },
};

// 3. Кладовая
export const PantryAPI = {
  getAll: async (category?: string) => {
    try {
      const data = await request(`/pantry${category ? `?category=${category}` : ''}`);
      const rawData = Array.isArray(data) ? data : [];
      const seen = new Set<string>();
      const safeData = rawData.filter((it: any) => {
        const k = (it?.name || '').trim().toLowerCase();
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (!category) {
        await LocalStorage.setPantry(safeData);
      }
      return safeData;
    } catch {
      const cached = await LocalStorage.getPantry(category);
      const seen = new Set<string>();
      return (cached || []).filter((it: any) => {
        const k = (it?.name || '').trim().toLowerCase();
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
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
    const cleanName = (payload.name || '').trim().toLowerCase();
    const all = await LocalStorage.getPantry();
    const existingIndex = all.findIndex((p: any) => (p.name || '').trim().toLowerCase() === cleanName);
    let newItem: any;

    if (existingIndex >= 0) {
      const current = all[existingIndex];
      const additional = payload.quantity !== undefined && payload.quantity !== null ? payload.quantity : 0;
      current.quantity = (current.quantity !== undefined && current.quantity !== null) ? current.quantity + additional : additional;
      if (payload.unit) current.unit = payload.unit;
      newItem = current;
      await LocalStorage.setPantry([...all]);
    } else {
      newItem = {
        id: Date.now(),
        ...payload,
        quantity: payload.quantity !== undefined ? payload.quantity : null,
        is_low: false,
      };
      await LocalStorage.setPantry([...all, newItem]);
    }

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

  getAIChefAdvice: async (
    currentPantry?: any[],
    onProgress?: (stage: string, progress: number) => void
  ) => {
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

      // Вариант А: Мгновенный ответ из SQLite кэша
      if (data && data.status !== 'processing' && Array.isArray(data.ideas) && data.ideas.length > 0) {
        if (onProgress) {
          onProgress('Готово!', 100);
        }
        return data;
      }

      // Вариант Б: Задача в процессе генерации ("status": "processing")
      if (data && data.status === 'processing' && data.task_id) {
        const taskId = data.task_id;
        if (onProgress && data.stage) {
          onProgress(data.stage, data.progress || 20);
        }

        const startTime = Date.now();
        const maxWaitMs = 32000;

        while (Date.now() - startTime < maxWaitMs) {
          await new Promise((resolve) => setTimeout(resolve, 900));
          try {
            const statusRes = await request(`/pantry/ai-suggest/status?task_id=${taskId}`);
            if (statusRes) {
              if (onProgress && statusRes.stage) {
                onProgress(statusRes.stage, statusRes.progress || 50);
              }
              if (statusRes.status === 'ready' && statusRes.result) {
                if (onProgress) {
                  onProgress('Готово!', 100);
                }
                return statusRes.result;
              }
              if (statusRes.status === 'failed') {
                break;
              }
            }
          } catch (pollErr) {
            console.warn('Status poll error:', pollErr);
          }
        }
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

    const ideas: any[] = [];

    // Хелпер сопоставления продуктов по регулярным выражениям
    const findItems = (patterns: RegExp[]) =>
      names.filter((n: string) => patterns.some((p) => p.test(n)));

    const meatItems = findItems([/фарш/i, /мясо/i, /говяд/i, /свинин/i, /куриц/i, /цыпл/i, /индейк/i, /сосиск/i, /колбас/i, /ветчин/i]);
    const potatoItems = findItems([/картоф/i]);
    const cabbageItems = findItems([/капуст/i]);
    const pastaItems = findItems([/макарон/i, /паста/i, /спагетт/i, /лапш/i, /вермишел/i]);
    const riceItems = findItems([/рис/i]);
    const buckwheatItems = findItems([/гречк/i]);
    const dairyItems = findItems([/молок/i, /творог/i, /сыр/i, /яйц/i, /сметан/i]);
    const otherVeggieItems = findItems([/морков/i, /лук/i, /чеснок/i, /помидор/i, /томат/i, /огур/i, /перец/i, /кабач/i, /баклажан/i, /гриб/i]);

    const primeMeat = meatItems[0];
    const isMince = primeMeat ? /фарш/i.test(primeMeat) : false;
    const meatLabel = primeMeat ? primeMeat.toLowerCase() : 'мясо';

    // 1. Основное горячее мясное / комбинированное блюдо
    if (primeMeat && cabbageItems.length > 0 && potatoItems.length > 0) {
      // Идеальное сочетание: Мясо/Фарш + Капуста + Картофель
      ideas.push({
        id: 'smart-stew-all',
        title: isMince ? 'Домашнее рагу с фаршем и овощами' : 'Сытное рагу с мясом, картофелем и капустой',
        description: `Ароматное горячее рагу из ${meatLabel}, молодой капусты и картофеля`,
        prep_time_minutes: 35,
        category: 'main',
        instructions:
          `1. Очистите ${potatoItems[0].toLowerCase()} и нарежьте кубиками. ${cabbageItems[0]} тонко нашинкуйте соломкой.\n` +
          `2. В глубокой сковороде или сотейнике разогрейте масло и обжарьте ${meatLabel} 6-8 минут, ${isMince ? 'разбивая комочки лопаткой' : 'до золотистой корочки'}.\n` +
          `3. Добавьте нарезанный картофель и капусту, влейте 150 мл воды или бульона, посолите по вкусу и тушите под крышкой на умеренном огне 25-30 минут до мягкости овощей.`,
        used_pantry_ingredients: [primeMeat, cabbageItems[0], potatoItems[0]],
        missing_ingredients: ['Томатная паста', 'Свежая зелень'],
      });
    } else if (primeMeat && cabbageItems.length > 0) {
      // Мясо/Фарш + Капуста
      ideas.push({
        id: 'smart-meat-cabbage',
        title: isMince ? 'Сочная тушеная капуста с фаршем' : 'Тушеная капуста с мясом по-домашнему',
        description: `Нежная капуста, тушенная с обжаренным ${meatLabel} и пряностями`,
        prep_time_minutes: 30,
        category: 'main',
        instructions:
          `1. Тонко нашинкуйте ${cabbageItems[0].toLowerCase()} и слегка помните руками с щепоткой соли.\n` +
          `2. На разогретой сковороде с маслом обжарьте ${meatLabel} 7-8 минут.\n` +
          `3. Добавьте капусту к мясу, перемешайте, влейте 50-70 мл воды и тушите под крышкой 20 минут до тающей мягкости.`,
        used_pantry_ingredients: [primeMeat, cabbageItems[0]],
        missing_ingredients: ['Томатная паста', 'Черный перец'],
      });
    } else if (primeMeat && potatoItems.length > 0) {
      // Мясо/Фарш + Картофель
      ideas.push({
        id: 'smart-meat-potato',
        title: isMince ? 'Жареный картофель с сочным фаршем' : 'Жареный картофель с мясом по-домашнему',
        description: `Золотистый румяный картофель с ароматным ${meatLabel} и специями`,
        prep_time_minutes: 30,
        category: 'main',
        instructions:
          `1. Очистите ${potatoItems[0].toLowerCase()} и нарежьте аккуратной соломкой или брусочками.\n` +
          `2. На разогретой сковороде обжарьте ${meatLabel} 6 минут до выпаривания сока.\n` +
          `3. Добавьте картофель и жарьте на среднем огне 15-20 минут до аппетитной корочки. Посолите в самом конце.`,
        used_pantry_ingredients: [primeMeat, potatoItems[0]],
        missing_ingredients: ['Чеснок', 'Свежая зелень'],
      });
    } else if (primeMeat && pastaItems.length > 0) {
      // Мясо/Фарш + Макароны
      ideas.push({
        id: 'smart-meat-pasta',
        title: isMince ? 'Макароны по-флотски' : 'Сытная паста с сочным мясом',
        description: `Классическое домашнее блюдо: горячие макароны с аппетитным ${meatLabel}`,
        prep_time_minutes: 25,
        category: 'main',
        instructions:
          `1. Отварите ${pastaItems[0].toLowerCase()} в кипящей подсоленной воде аль-денте.\n` +
          `2. На сковороде с маслом обжарьте ${meatLabel} 8-10 минут до золотистого цвета.\n` +
          `3. Переложите пасту в сковороду к мясу, поперчите, перемешайте и прогрейте вместе 2 минуты.`,
        used_pantry_ingredients: [primeMeat, pastaItems[0]],
        missing_ingredients: ['Сливочное масло', 'Черный перец'],
      });
    } else if (primeMeat && riceItems.length > 0) {
      // Мясо/Фарш + Рис
      ideas.push({
        id: 'smart-meat-rice',
        title: isMince ? 'Домашний плов с фаршем' : 'Ароматный плов с мясом по-домашнему',
        description: `Рассыпчатый пряный рис с обжаренным ${meatLabel}`,
        prep_time_minutes: 35,
        category: 'main',
        instructions:
          `1. Тщательно промойте ${riceItems[0].toLowerCase()} в проточной воде.\n` +
          `2. Обжарьте ${meatLabel} в сотейнике или глубокой сковороде 8 минут.\n` +
          `3. Засыпьте рис ровным слоем сверху, залейте горячей водой на 1.5 см выше крупы, посолите и томите под крышкой 20 минут.`,
        used_pantry_ingredients: [primeMeat, riceItems[0]],
        missing_ingredients: ['Морковь', 'Чеснок'],
      });
    } else if (primeMeat && buckwheatItems.length > 0) {
      // Мясо/Фарш + Гречка
      ideas.push({
        id: 'smart-meat-buckwheat',
        title: 'Гречка по-купечески с мясом',
        description: `Сытная рассыпчатая гречка, томленная с ${meatLabel}`,
        prep_time_minutes: 30,
        category: 'main',
        instructions:
          `1. Промойте ${buckwheatItems[0].toLowerCase()}. На сковороде обжарьте ${meatLabel} 7 минут.\n` +
          `2. Всыпьте гречку к мясу, залейте горячей водой в пропорции 1:2, посолите.\n` +
          `3. Закройте крышкой и томите на медленном огне 15-18 минут до готовности.`,
        used_pantry_ingredients: [primeMeat, buckwheatItems[0]],
        missing_ingredients: ['Сливочное масло', 'Лук репчатый'],
      });
    } else if (primeMeat) {
      // Только мясо/фарш
      ideas.push({
        id: 'smart-meat-solo',
        title: isMince ? 'Сочные мясные котлеты по-домашнему' : 'Сочное мясное рагу в собственном соку',
        description: `Аппетитное блюдо из ${meatLabel} с хрустящей корочкой`,
        prep_time_minutes: 25,
        category: 'main',
        instructions: isMince
          ? `1. Из ${meatLabel} сформируйте аккуратные котлетки, посолите и поперчите.\n2. Разогрейте сковороду с растительным маслом.\n3. Обжарьте котлеты с двух сторон по 5-6 минут на среднем огне до румяной корочки.`
          : `1. Нарежьте ${meatLabel} порционными кусочками.\n2. Быстро обжарьте на сильном огне 6-7 минут.\n3. Убавьте огонь, добавьте немного воды, специи и тушите под крышкой 25 минут.`,
        used_pantry_ingredients: [primeMeat],
        missing_ingredients: ['Специи для мяса', 'Чеснок'],
      });
    }

    // 2. Второе блюдо (Альтернатива или гарнир/салат)
    if (cabbageItems.length > 0 && potatoItems.length > 0 && ideas.length > 0 && ideas[0].id !== 'smart-stew-all') {
      ideas.push({
        id: 'smart-veg-stew',
        title: 'Овощное рагу из капусты и картофеля',
        description: 'Легкое и сытное горячее овощное блюдо',
        prep_time_minutes: 25,
        category: 'main',
        instructions:
          `1. Нарежьте ${potatoItems[0].toLowerCase()} кубиками, а ${cabbageItems[0].toLowerCase()} нашинкуйте соломкой.\n` +
          `2. Обжарьте картофель на сковороде 5 минут на растительном масле.\n` +
          `3. Добавьте капусту, влейте 100 мл воды, посолите и тушите под крышкой 20 минут до мягкости.`,
        used_pantry_ingredients: [potatoItems[0], cabbageItems[0]],
        missing_ingredients: ['Растительное масло', 'Свежая зелень'],
      });
    } else if (cabbageItems.length > 0) {
      ideas.push({
        id: 'smart-cabbage-salad',
        title: 'Хрустящий витаминный салат из капусты',
        description: 'Свежий и сочный салат с легкой кислинкой',
        prep_time_minutes: 10,
        category: 'soup',
        instructions:
          `1. Тонко нашинкуйте ${cabbageItems[0].toLowerCase()} острым ножом.\n` +
          `2. Посыпьте щепоткой соли и слегка помните руками 30 секунд, чтобы она пустила сок.\n` +
          `3. Заправьте ложкой растительного масла или соком лимона и подавайте к столу.`,
        used_pantry_ingredients: [cabbageItems[0]],
        missing_ingredients: ['Растительное масло', 'Свежий укроп'],
      });
    } else if (potatoItems.length > 0 && (!primeMeat || ideas.length < 2)) {
      ideas.push({
        id: 'smart-potato-baked',
        title: 'Золотистый картофель по-деревенски со специями',
        description: 'Хрустящие дольки запеченного картофеля с пряным ароматом',
        prep_time_minutes: 30,
        category: 'main',
        instructions:
          `1. Вымойте ${potatoItems[0].toLowerCase()} и нарежьте аппетитными дольками.\n` +
          `2. Перемешайте с 1-2 ложками масла, солью, паприкой и сушеным чесноком.\n` +
          `3. Запекайте в духовке при 200°C 25-30 минут или обжарьте на сковороде под крышкой.`,
        used_pantry_ingredients: [potatoItems[0]],
        missing_ingredients: ['Паприка', 'Чеснок'],
      });
    } else if (pastaItems.length > 0 && (!primeMeat || ideas.length < 2)) {
      ideas.push({
        id: 'smart-pasta-solo',
        title: 'Паста с чесночным маслом и сыром',
        description: 'Быстрое и сытное блюдо по-итальянски',
        prep_time_minutes: 15,
        category: 'main',
        instructions:
          `1. Отварите ${pastaItems[0].toLowerCase()} в кипящей подсоленной воде.\n` +
          `2. На сковороде слегка прогрейте масло с измельченным чесноком.\n` +
          `3. Соедините с горячими макаронами, посыпьте тертым сыром и перемешайте.`,
        used_pantry_ingredients: [pastaItems[0]],
        missing_ingredients: ['Сливочное масло', 'Сыр'],
      });
    } else if (riceItems.length > 0 && (!primeMeat || ideas.length < 2)) {
      ideas.push({
        id: 'smart-rice-solo',
        title: 'Ароматный рассыпчатый рис со специями',
        description: 'Универсальный гарнир с золотистым оттенком',
        prep_time_minutes: 20,
        category: 'main',
        instructions:
          `1. Промойте ${riceItems[0].toLowerCase()} и залейте водой в пропорции 1:2.\n` +
          `2. Доведите до кипения, убавьте огонь до минимума и варите 15 минут под крышкой.\n` +
          `3. Вмешайте кусочек масла и щепотку соли, дайте постоять 5 минут.`,
        used_pantry_ingredients: [riceItems[0]],
        missing_ingredients: ['Сливочное масло', 'Куркума'],
      });
    }

    // 3. Молочное / Яичное блюдо или завтрак
    if (dairyItems.length > 0) {
      ideas.push({
        id: 'smart-dairy',
        title: 'Нежный омлет от Шефа с сыром',
        description: 'Быстрое воздушное блюдо для идеального завтрака',
        prep_time_minutes: 15,
        category: 'dessert',
        instructions:
          `1. Соедините ${dairyItems.slice(0, 2).map((d: string) => d.toLowerCase()).join(' и ')} в миске и взбейте вилкой со щепоткой соли.\n` +
          `2. Разогрейте сковороду со сливочным маслом.\n` +
          `3. Вылейте смесь и готовьте на среднем огне 5-7 минут под крышкой до золотистой корочки.`,
        used_pantry_ingredients: dairyItems.slice(0, 2),
        missing_ingredients: ['Сливочное масло', 'Свежая зелень'],
      });
    }

    // 4. Овощное соте (если есть другие овощи)
    if (otherVeggieItems.length > 0 && ideas.length < 3) {
      ideas.push({
        id: 'smart-veggie-saute',
        title: 'Ароматное овощное соте',
        description: 'Сочное и полезное горячее овощное блюдо',
        prep_time_minutes: 20,
        category: 'main',
        instructions:
          `1. Нарежьте ${otherVeggieItems.slice(0, 2).map((v: string) => v.toLowerCase()).join(' и ')} соломкой или кубиками.\n` +
          `2. Быстро обжарьте на сковороде с растительным маслом 5-7 минут.\n` +
          `3. Посолите, добавьте специи и тушите под крышкой до готовности.`,
        used_pantry_ingredients: otherVeggieItems.slice(0, 2),
        missing_ingredients: ['Оливковое масло', 'Прованские травы'],
      });
    }

    // Если список пуст или набралось меньше 2 идей, добавляем второе блюдо из мяса (например, жареный картофель с фаршем)
    if (primeMeat && potatoItems.length > 0 && ideas.length === 1 && ideas[0].id === 'smart-stew-all') {
      ideas.push({
        id: 'smart-meat-potato-2',
        title: isMince ? 'Жареный картофель с сочным фаршем' : 'Жареный картофель с мясом по-домашнему',
        description: `Золотистый румяный картофель с ароматным ${meatLabel}`,
        prep_time_minutes: 30,
        category: 'main',
        instructions:
          `1. Очистите ${potatoItems[0].toLowerCase()} и нарежьте соломкой.\n` +
          `2. Обжарьте ${meatLabel} на сковороде 6 минут.\n` +
          `3. Добавьте картофель и жарьте 15-20 минут до румяной корочки, посолив перед выключением.`,
        used_pantry_ingredients: [primeMeat, potatoItems[0]],
        missing_ingredients: ['Чеснок', 'Свежая зелень'],
      });
    }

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
      // Имена товаров, созданных конвертацией из буфера, могут быть зашифрованы
      // клиентским E2EE-ключом (сервер копирует raw_text как есть) — дешифруем здесь.
      const safeData = await Promise.all(
        (Array.isArray(data) ? data : []).map(async (item: any) => ({
          ...item,
          name: await E2EEService.decrypt(item.name),
        }))
      );
      if (bought === undefined) {
        await LocalStorage.setShopping(safeData);
      }
      updateAppWidgets();
      return safeData;
    } catch {
      const cached = await LocalStorage.getShopping(bought);
      return await Promise.all(
        (cached || []).map(async (item: any) => ({
          ...item,
          name: await E2EEService.decrypt(item.name),
        }))
      );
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
      const safeData = Array.isArray(data) ? data : [];
      if (!qs) {
        await LocalStorage.setRecipes(safeData);
      }
      return safeData;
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
    const cleanTitle = (recipe.title || '').trim();
    if (!cleanTitle) {
      throw new Error('Название рецепта не может быть пустым');
    }

    const all = await LocalStorage.getRecipes();
    const existing = all.find(
      (r: any) => (r.title || '').trim().toLowerCase() === cleanTitle.toLowerCase()
    );
    if (existing) {
      throw new Error(`Рецепт с названием «${cleanTitle}» уже существует`);
    }

    try {
      console.log('recipe sending to backend');
      const serverRecipe = await request('/recipes', {
        method: 'POST',
        body: JSON.stringify({ ...recipe, title: cleanTitle }),
      });
      await LocalStorage.setRecipes([...all, serverRecipe]);
      return serverRecipe;
    } catch (err: any) {
      // Пробрасываем только явные ошибки валидации данных (например, дубликат рецепта)
      const isValidationError =
        err?.message?.includes('уже существует') ||
        err?.message?.includes('не может быть пустым') ||
        err?.message?.includes('400');

      if (isValidationError) {
        throw err;
      }

      const newRecipe = { id: Date.now(), ...recipe, title: cleanTitle, can_cook: true };
      await LocalStorage.setRecipes([...all, newRecipe]);
      await LocalStorage.enqueueAction({
        type: 'RECIPE_CREATE',
        endpoint: '/recipes',
        method: 'POST',
        body: { ...recipe, title: cleanTitle },
      });
      console.log('recipe saved to localstorage (offline)');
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
    let authPassword = password;
    try {
      const keys = await E2EEService.deriveAccountKeys(username, password);
      await E2EEService.setKey(keys.dataKey);
      authPassword = keys.authKey;
    } catch (e) {
      console.warn('E2EE key derivation skipped in register:', e);
    }

    const data = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password: authPassword }),
    });
    if (data?.access_token) {
      resetSessionExpired();
      await LocalStorage.setToken(data.access_token);
      await LocalStorage.setUser(data.user);
    }
    return data;
  },

  login: async (username: string, password: string) => {
    let authPassword = password;
    let derivedDataKey: string | null = null;
    try {
      const keys = await E2EEService.deriveAccountKeys(username, password);
      derivedDataKey = keys.dataKey;
      authPassword = keys.authKey;
    } catch (e) {
      console.warn('E2EE key derivation skipped in login:', e);
    }

    let data;
    try {
      data = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password: authPassword }),
      });
    } catch (err: any) {
      // Fallback на raw password для legacy пользователей, зарегистрированных до E2EE
      if (err?.message?.includes('Неверный') || err?.message?.includes('400')) {
        data = await request('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
      } else {
        throw err;
      }
    }

    if (data?.access_token) {
      resetSessionExpired();
      await LocalStorage.setToken(data.access_token);
      await LocalStorage.setUser(data.user);
      if (derivedDataKey) {
        await E2EEService.setKey(derivedDataKey);
      }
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
      if (e instanceof SessionExpiredError) {
        return null;
      }
      return await LocalStorage.getUser();
    }
  },

  logout: async () => {
    await E2EEService.clearKey();
    await LocalStorage.logout();
    disconnectInboxWebSocket();
    connectInboxWebSocket();
    updateAppWidgets();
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

    // Записи с префиксом ENC:v1 в гостевой очереди — либо зашифрованные текущим
    // ключом оффлайн-записи (их оставляем как есть), либо остатки прошлой сессии
    // с чужим ключом (пропускаем, чтобы они не перетекали в текущий аккаунт).
    const encInbox = (
      await Promise.all(
        (inbox || []).map(async (i: any) => {
          if (E2EEService.isEncrypted(i.raw_text)) {
            const decrypted = await E2EEService.decrypt(i.raw_text);
            if (E2EEService.isEncrypted(decrypted)) {
              console.warn('syncGuestData: пропуск inbox-записи с чужим E2EE-ключом');
              return null;
            }
            return { raw_text: i.raw_text, source: i.source || 'text' };
          }
          return {
            raw_text: await E2EEService.encrypt(i.raw_text),
            source: i.source || 'text',
          };
        })
      )
    ).filter(Boolean);

    const encTasks = (
      await Promise.all(
        (tasks || []).map(async (t: any) => {
          const checkField = async (v: any) => {
            if (!E2EEService.isEncrypted(v)) return { ok: true, value: await E2EEService.encrypt(v) };
            const decrypted = await E2EEService.decrypt(v);
            return E2EEService.isEncrypted(decrypted) ? { ok: false, value: v } : { ok: true, value: v };
          };
          const title = await checkField(t.title);
          const description = t.description ? await checkField(t.description) : { ok: true, value: t.description };
          if (!title.ok || !description.ok) {
            console.warn('syncGuestData: пропуск задачи с чужим E2EE-ключом');
            return null;
          }
          return {
            title: title.value,
            description: description.value,
            timeframe: t.timeframe || 'today',
            is_completed: !!t.is_completed,
            category: t.category,
          };
        })
      )
    ).filter(Boolean);

    try {
      const result = await request('/auth/sync', {
        method: 'POST',
        body: JSON.stringify({
          inbox_items: encInbox,
          tasks: encTasks,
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
      // Очищаем оффлайн очередь, т.к. актуальное состояние уже сохранено на сервере
      await LocalStorage.clearQueue();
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
export { connectInboxWebSocket, disconnectInboxWebSocket, subscribeToInboxEvents } from './inboxSocket';
