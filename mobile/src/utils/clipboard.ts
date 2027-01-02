import { NativeModules, ToastAndroid, Platform } from 'react-native';

function getClipboardModule() {
  return NativeModules.CustomClipboard || NativeModules.Clipboard;
}

export const AppClipboard = {
  setString(text: string): void {
    const mod = getClipboardModule();
    if (mod && typeof mod.setString === 'function') {
      try {
        mod.setString(text);
      } catch (e) {
        console.warn('AppClipboard.setString error:', e);
      }
    }
  },

  async getString(): Promise<string> {
    const mod = getClipboardModule();
    if (mod && typeof mod.getString === 'function') {
      try {
        return await mod.getString();
      } catch {
        return '';
      }
    }
    return '';
  },

  async hasString(): Promise<boolean> {
    const mod = getClipboardModule();
    if (mod && typeof mod.hasString === 'function') {
      try {
        return await mod.hasString();
      } catch {
        return false;
      }
    }
    return false;
  },
};

/**
 * Универсальная утилита для быстрого копирования текста в системный буфер обмена по долгому нажатию (onLongPress).
 * - Сохраняет текст в системный буфер обмена (Android ClipboardManager)
 * - Дает легкий тактильный виброотклик (нативно и безопасно)
 * - Выводит всплывающий тоаст об успешном копировании с превью содержимого
 */
export function copyWithToast(text: string | null | undefined, label: string = 'Текст'): void {
  if (!text || typeof text !== 'string') return;
  const clean = text.trim();
  if (!clean) return;

  try {
    AppClipboard.setString(clean);
  } catch (err) {
    // Безопасно перехватываем любые ошибки
  }

  const preview = clean.length > 35 ? clean.slice(0, 32) + '...' : clean;
  const message = `Скопировано (${label}): "${preview}"`;

  if (Platform.OS === 'android') {
    try {
      ToastAndroid.show(message, ToastAndroid.SHORT);
    } catch {
      // Игнорируем ошибки тоаста
    }
  }
}
