import { NativeModules, ToastAndroid, Platform, Vibration } from 'react-native';

const { CustomClipboard } = NativeModules;

export const AppClipboard = {
  setString(text: string): void {
    if (CustomClipboard && typeof CustomClipboard.setString === 'function') {
      CustomClipboard.setString(text);
    }
  },

  async getString(): Promise<string> {
    if (CustomClipboard && typeof CustomClipboard.getString === 'function') {
      try {
        return await CustomClipboard.getString();
      } catch {
        return '';
      }
    }
    return '';
  },

  async hasString(): Promise<boolean> {
    if (CustomClipboard && typeof CustomClipboard.hasString === 'function') {
      try {
        return await CustomClipboard.hasString();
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
 * - Дает легкий тактильный виброотклик
 * - Выводит всплывающий тоаст об успешном копировании с превью содержимого
 */
export function copyWithToast(text: string | null | undefined, label: string = 'Текст'): void {
  if (!text || typeof text !== 'string') return;
  const clean = text.trim();
  if (!clean) return;

  try {
    AppClipboard.setString(clean);
  } catch (err) {
    console.warn('Clipboard setString error:', err);
  }

  try {
    Vibration.vibrate(40);
  } catch {
    // Игнорируем отсутствие вибромотора
  }

  const preview = clean.length > 35 ? clean.slice(0, 32) + '...' : clean;
  const message = `Скопировано: "${preview}"`;

  if (Platform.OS === 'android') {
    try {
      ToastAndroid.showWithGravityAndOffset(
        message,
        ToastAndroid.SHORT,
        ToastAndroid.BOTTOM,
        0,
        120
      );
    } catch {
      // Игнорируем ошибки тоаста
    }
  }
}
